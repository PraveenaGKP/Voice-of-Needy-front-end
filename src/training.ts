import {hasEnrollment} from './registration.ts'
import type {AttendanceMark,AttendanceSheet,Batch,Participant,Store,TrainingMovement} from './data.ts'

export function localToday(){
  const date=new Date()
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}

const orderedDays=(batch:Batch)=>(batch.attendanceSheets??[]).filter(sheet=>sheet.day!==null).sort((a,b)=>a.day!-b.day!)
export const rosterFor=(store:Store,batchId:string)=>store.people.filter(person=>person.batch===batchId&&hasEnrollment(person))

function nextMark(previous:AttendanceMark|undefined,mark:AttendanceMark|undefined){
  if(previous)return mark?.status!==undefined&&mark.status!=='D'&&mark.reentry?undefined:previous
  return mark?.status==='D'&&!mark.inherited?mark:undefined
}

export function previousDropout(batch:Batch,personKey:string,day:number){
  let previous:AttendanceMark|undefined
  for(const sheet of orderedDays(batch)){
    if(sheet.day!>=day)break
    previous=nextMark(previous,sheet.marks[personKey])
  }
  return previous
}

export function attendanceDraft(batch:Batch,day:number,roster:Participant[]){
  const stored=batch.attendanceSheets?.find(sheet=>sheet.day===day)
  const marks:Record<string,AttendanceMark>={}
  for(const person of roster){
    const previous=previousDropout(batch,person.key,day)
    const mark=stored?.marks[person.key]
    if(previous&&(!mark?.reentry||mark.status==='D'))marks[person.key]={...previous,inherited:true}
    else if(mark&&!mark.inherited)marks[person.key]=mark
  }
  return {date:stored?.date??localToday(),marks}
}

function projectAttendance(person:Participant,batch:Batch){
  const attendance:Participant['attendance']=[]
  const movements:TrainingMovement[]=[]
  let previous:AttendanceMark|undefined
  let completion=''
  for(const sheet of orderedDays(batch)){
    const mark=sheet.marks[person.key]
    const next=nextMark(previous,mark)
    if(!previous&&next)movements.push({kind:'dropout',date:sheet.date,reason:next.reason==='Other'?next.other:next.reason})
    if(previous&&!next)movements.push({kind:'reentry',date:sheet.date})
    if(mark&&mark.status!=='D'&&!next){
      attendance.push({date:sheet.date,day:sheet.day!,present:mark.status==='P'})
      if(sheet.day===45)completion=sheet.date
    }
    previous=next
  }
  const last=movements.findLast(move=>move.kind==='dropout')
  const returned=movements.at(-1)?.kind==='reentry'?movements.at(-1)!.date:''
  const existingCompletion=person.trained===person.attendanceCompletion?'':person.trained
  return {...person,attendance,trainingMovements:movements,dropout:last?.date??'',dropoutReason:last?.reason??'',reentry:returned,
    trained:existingCompletion||completion,attendanceCompletion:existingCompletion?undefined:completion||undefined}
}

export function droppedOutAt(person:Participant,at:string){
  if(!person.trainingMovements)return Boolean(person.dropout&&person.dropout<=at&&(!person.reentry||person.reentry>at))
  return person.trainingMovements.findLast(move=>move.date<=at)?.kind==='dropout'
}

export function saveAttendance(store:Store,batchId:string,sheet:AttendanceSheet,today=localToday()){
  const batch=store.batches.find(batch=>batch.id===batchId)
  if(!batch)throw Error('Choose a batch.')
  if(!/^\d{4}-\d{2}-\d{2}$/.test(sheet.date)||Number.isNaN(Date.parse(sheet.date))||new Date(sheet.date).toISOString().slice(0,10)!==sheet.date||sheet.date>today)throw Error('Enter a valid date on or before today.')
  const sheets=batch.attendanceSheets??[]
  if(sheets.some(existing=>existing.date===sheet.date&&(existing.day===null)!==(sheet.day===null)))throw Error('A holiday and a training day cannot share the same date.')
  const roster=rosterFor(store,batchId)
  if(sheet.day!==null){
    if(!Number.isInteger(sheet.day)||sheet.day<1||sheet.day>45)throw Error('Choose a training day from 1 to 45.')
    if(!roster.length)throw Error('This batch has no enrolled candidates.')
    if(roster.some(person=>!sheet.marks[person.key]))throw Error('Mark attendance for each candidate.')
    for(const person of roster){
      const mark=sheet.marks[person.key], previous=previousDropout(batch,person.key,sheet.day)
      if(mark.status==='D'&&(!mark.reason?.trim()||mark.reason==='Other'&&!mark.other?.trim()))throw Error('Enter a reason for each dropout.')
      if(previous&&mark.status!=='D'&&!mark.reentry)throw Error('Confirm training re-entry before saving.')
    }
  }
  const updated={...batch,attendanceSheets:[...sheets.filter(existing=>sheet.day===null?existing.day!==null||existing.date!==sheet.date:existing.day!==sheet.day),sheet]}
  const keys=new Set(roster.map(person=>person.key))
  return {...store,batches:store.batches.map(item=>item.id===batchId?updated:item),
    people:sheet.day===null?store.people:store.people.map(person=>keys.has(person.key)?projectAttendance(person,updated):person)}
}

export function migrateAttendance(store:Store){
  const projected=new Map<string,Participant>()
  const batches=store.batches.map(batch=>{
    if(batch.attendanceSheets)return batch
    const roster=store.people.filter(person=>person.batch===batch.id&&person.enrolled)
    const dates=[...new Set(roster.flatMap(person=>[...person.attendance.map(mark=>mark.date),person.dropout,person.reentry].filter(Boolean)))].sort()
    const marksByPerson=roster.map(person=>({person,attendance:new Map(person.attendance.map(mark=>[mark.date,mark]))}))
    const attendanceSheets:AttendanceSheet[]=dates.map((date,index)=>{
      const marks:Record<string,AttendanceMark>={}
      for(const {person,attendance} of marksByPerson){
        const mark=attendance.get(date)
        if(person.dropout===date)marks[person.key]={status:'D',reason:person.dropoutReason}
        else if(person.reentry===date)marks[person.key]={status:mark?.present?'P':'A',reentry:true}
        else if(mark)marks[person.key]={status:mark.present?'P':'A'}
      }
      return {day:index+1,date,marks}
    })
    const updated={...batch,attendanceSheets}
    for(const person of roster)projected.set(person.key,projectAttendance(person,updated))
    return updated
  })
  return {...store,batches,people:store.people.map(person=>projected.get(person.key)??person)}
}
