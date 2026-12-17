import {ACTIONS,formFields} from './actions.ts'
import type {Action,FormField} from './actions.ts'
import {AS_OF,MILESTONES,event,month,sessionsForBatch} from './data.ts'
import type {AttendanceSheet,Batch,Participant,PlacementAttempt,PlacementOutcome,Store} from './data.ts'
import type {Scope} from './metrics.ts'
import {saveAttendance} from './training.ts'
import {candidateNumber,hasEnrollment} from './registration.ts'
import {workflowPages} from './workflow-register.ts'
import type {PlacementState,RecordRef,SavedDetails,SummaryPart,WorkflowChange,WorkflowKind} from './workflow-register.ts'

const titles:Record<Exclude<WorkflowKind,'attendance'>,string>={
  completion:'Mark session / module complete',batch:'Create batch',enrollment:'Enroll candidate',
  readiness:'Update candidate readiness',placement:'Add Placement Record',followup:'Add Follow-up Record',employer:'Add employer',
}
export const workflowAction=(kind:Exclude<WorkflowKind,'attendance'>)=>ACTIONS[workflowPages[kind]].find(action=>action.title===titles[kind])!
const unavailable=():never=>{throw Error('The register entry is unavailable.')}
const text=(key:string,label:string,value:string):FormField=>({key,label,value,readOnly:true,optional:!value})
const placementState=(person:Participant):PlacementState=>{
  const {employer,vacancy,role,interview,interviewResult,offer,joining,verified,salary,nextFollow}=person
  return {employer,vacancy,role,interview,interviewResult,offer,joining,verified,salary,nextFollow}
}
const byPerson=(store:Store,key:string)=>store.people.find(person=>person.key===key)??unavailable()
const byBatch=(store:Store,id:string)=>store.batches.find(batch=>batch.id===id)??unavailable()
const byPlacement=(store:Store,id:string)=>store.placementAttempts.find(attempt=>attempt.id===id)??unavailable()

export function followupRef(store:Store,rowId:string):RecordRef{
  const match=rowId.match(/^(.*)-(\d+)$/)
  if(!match)return unavailable()
  const person=byPerson(store,match[1])
  const milestone=MILESTONES.find(value=>String(value)===match[2])??unavailable()
  return {kind:'followup',id:person.key+'|'+(person.followups[milestone]?.id??'pending:'+milestone)}
}
function followupFor(store:Store,id:string){
  const [key,target]=id.split('|')
  const person=byPerson(store,key)
  const milestone=MILESTONES.find(value=>person.followups[value]?.id===target||target==='pending:'+value)??unavailable()
  return {person,milestone,followup:person.followups[milestone]}
}

export function attendanceRef(batch:string,sheet:{day:number|null;date:string}):RecordRef{
  return {kind:'attendance',id:batch+'|'+(sheet.day??sheet.date)}
}
export function attendanceFor(store:Store,ref:RecordRef){
  const [batchId,day]=ref.id.split('|')
  const batch=byBatch(store,batchId)
  const sheet=batch.attendanceSheets?.find(sheet=>(sheet.day===null?sheet.date:String(sheet.day))===day)??unavailable()
  return {batch,sheet}
}

export function applyAttendanceWorkflow(store:Store,batchId:string,sheet:AttendanceSheet,ref?:RecordRef):WorkflowChange{
  const batch=byBatch(store,batchId)
  const existing=ref?attendanceFor(store,ref).sheet:batch.attendanceSheets?.find(item=>item.day===sheet.day&&(item.day!==null||item.date===sheet.date))
  if(existing?.day===null&&existing.date!==sheet.date&&batch.attendanceSheets?.some(item=>item.day===null&&item.date===sheet.date))throw Error('A holiday already exists for this date.')
  const update=existing?.day===null&&existing.date!==sheet.date
    ? {...store,batches:store.batches.map(item=>item.id===batchId?{...item,attendanceSheets:item.attendanceSheets?.filter(old=>old!==existing)}:item)}
    : store
  const record=attendanceRef(batchId,sheet)
  const marks=Object.values(sheet.marks)
  const summary:SummaryPart[]=[batchId,sheet.day===null?'Holiday':{label:'Day {day}',value:sheet.day},...(['P','A','D'] as const).map(status=>({label:status,value:marks.filter(mark=>mark.status===status).length}))]
  return {store:saveAttendance(update,batchId,sheet),record,name:batch.centre,publicId:batchId,summary,changed:existing?[
    ...(sheet.date!==existing.date?['Date']:[]),...(JSON.stringify(sheet.marks)!==JSON.stringify(existing.marks)?['Attendance']:[]),
  ]:[],editing:Boolean(existing)}
}

function asPlacement(attempt:PlacementAttempt){
  return {record:attempt.candidateKey,placementEmployer:attempt.employerId,placementVacancy:attempt.vacancyId,role:attempt.role,date:attempt.date,
    placementOutcome:attempt.outcome,income:String(attempt.income??0),rejectionReason:attempt.rejectionReason??'',nextStep:attempt.nextStep}
}
function formAction(original:Action,fields:Action['fields']):Action{
  return {...original,target:undefined,fields}
}
function pendingSessions(batch:Batch,details:SavedDetails){
  return batch.sessions.map(session=>details.sessions?.includes(session.id)?{...session,status:'Planned' as const}:session)
}

export function openWorkflowForm(store:Store,scope:Scope,kind:Exclude<WorkflowKind,'attendance'|'employer'>|'employer',ref?:RecordRef,saved?:SavedDetails){
  const original=workflowAction(kind)
  let action=original, values:Record<string,string>={}
  if(kind==='readiness'&&!ref){
    const enrolledScope={...scope,people:store.people.filter(hasEnrollment)}
    action=formAction(original,(s,_sc,v)=>{
      const person=v.record?store.people.find(item=>item.key===v.record&&hasEnrollment(item)&&item.batch===v.batch):undefined
      const latest=person?.events.findLast(event=>event.label===original.title)
      return formFields(original,s,enrolledScope,v).map(field=>{
        if(field.key==='date'&&latest)return {...field,value:latest.date}
        if(field.key==='note'&&latest)return {...field,value:latest.note}
        return field
      })
    })
  }
  if(ref){
    if(kind==='readiness'||kind==='enrollment'){
      const person=byPerson(store,ref.id)
      const notes=person.events.findLast(event=>event.label===original.title)
      const recordedDate=notes?.date||person.checks['Trainer sign-off']||scope.at
      values={...saved?.values,record:person.key,batch:person.batch,date:kind==='enrollment'?person.enrolled:recordedDate,note:notes?.note??saved?.values.note??''}
      action=formAction(original,(s,sc,v)=>[
        text('candidateName','Candidate name',person.name),text('candidateId','Candidate ID',candidateNumber(person)),
        ...(kind==='readiness'?[text('batchId','Batch',person.batch),text('centre','Centre',person.centre)]:[]),
        ...(kind==='enrollment'?[text('centre','Centre',person.centre),text('batchId','Batch ID',person.batch)]:[]),
        ...original.fields(s,sc,{...v,record:person.key}).filter(field=>kind!=='enrollment'||!['centre','batch'].includes(field.key)),
      ])
      if(kind==='readiness'){
        for(const key of ['profileStatus','documentsStatus','resumeStatus','interviewStatus','role','district','relocation','travel','access','readinessDecision'])delete values[key]
      }
    }else if(kind==='batch'){
      const batch=byBatch(store,ref.id)
      values={centre:batch.centre,project:batch.project,start:batch.start,end:batch.end,seats:String(batch.seats)}
      action=formAction(original,(s,sc,v)=>[text('batchId','Batch ID',batch.id),...original.fields(s,sc,v)])
    }else if(kind==='completion'){
      const detail=saved??unavailable()
      const batch=byBatch(store,detail.values.record)
      values={...detail.values}
      const basis={...batch,sessions:pendingSessions(batch,detail)}
      const model={...store,batches:store.batches.map(item=>item.id===batch.id?basis:item)}
      action=formAction(original,(_s,sc,v)=>[
        text('batchId','Batch ID',batch.id),
        text('completionMode','Completion type',values.mode),
        values.mode==='Module'?text('moduleName','Module',values.module):text('sessionName','Session',batch.sessions.find(session=>session.id===values.session)?.topic??values.session),
        ...original.fields(model,sc,{...values,...v,record:batch.id}).filter(field=>['date','status','note'].includes(field.key)),
      ])
    }else if(kind==='placement'){
      const attempt=byPlacement(store,ref.id), person=byPerson(store,attempt.candidateKey)
      values=asPlacement(attempt)
      action=formAction(original,(s,sc,v)=>[
        text('candidateName','Candidate name',person.name),text('candidateId','Candidate ID',candidateNumber(person)),
        ...original.fields(s,sc,v).map(field=>{
          if(field.key==='placementEmployer'&&!field.options?.some(option=>typeof option!=='string'&&option.value===attempt.employerId)){
            return {...field,options:[...field.options??[],{value:attempt.employerId,label:s.employers.find(item=>item.id===attempt.employerId)?.name??attempt.employerId}]}
          }
          if(field.key==='placementVacancy'&&v.placementEmployer===attempt.employerId){
            if(!attempt.vacancyId)return {...field,optional:true}
            if(!field.options?.some(option=>typeof option!=='string'&&option.value===attempt.vacancyId))return {...field,options:[...field.options??[],{value:attempt.vacancyId,label:attempt.role}]}
          }
          return field
        }),
      ])
    }else if(kind==='followup'){
      const {person,milestone,followup}=followupFor(store,ref.id)
      values={record:person.key,milestone:String(milestone),date:followup?.date??AS_OF,state:followup?.state??'Missing data',
        sameEmployer:followup?.sameEmployer??(followup?.state==='Same employer'?'Yes':followup?.state==='Different employer'?'No':'Not applicable'),
        note:followup?.note??'',nextStep:followup?.nextStep??'',reasonLeaving:followup?.reasonLeaving??'',currentIncome:String(followup?.currentIncome??0)}
      action=formAction(original,(s,sc,v)=>[text('candidateName','Candidate name',person.name),text('candidateId','Candidate ID',candidateNumber(person)),...original.fields(s,sc,v)])
    }
  }
  const fields=formFields(action,store,scope,values)
  const initial=Object.fromEntries(fields.map(field=>[field.key,values[field.key]??field.value??'']))
  return {action,values,initial,fields}
}

function replacePerson(store:Store,person:Participant):Store{
  return {...store,people:store.people.map(item=>item.key===person.key?person:item)}
}

function editPlacement(store:Store,attempt:PlacementAttempt,values:Record<string,string>,saved?:SavedDetails){
  const employer=store.employers.find(e=>e.id===values.placementEmployer)??unavailable()
  const reassigned=attempt.employerId!==employer.id||attempt.vacancyId!==values.placementVacancy
  const vacancy=employer.vacancies.find(v=>v.id===values.placementVacancy)
  if(reassigned&&(!employer.active||!vacancy||!vacancy.open||vacancy.seats<1||vacancy.closes<AS_OF))throw Error('Choose a current, open vacancy.')
  const outcome=values.placementOutcome as PlacementOutcome
  if(outcome==='Rejected'&&!values.rejectionReason)throw Error('Record the rejection reason.')
  if(outcome==='Placed'&&Number(values.income)<=0)throw Error('Record income for a placed candidate.')
  const oldPlaced=attempt.outcome==='Placed', placed=outcome==='Placed'
  const updated={...attempt,employerId:employer.id,vacancyId:values.placementVacancy,role:values.role,date:values.date,outcome,
    income:Number(values.income)||undefined,rejectionReason:values.rejectionReason,nextStep:values.nextStep}
  const employers=oldPlaced!==placed||reassigned?[...store.employers].map(e=>{
    const vacancies=e.vacancies.map(v=>{
      const release=oldPlaced&&e.id===attempt.employerId&&v.id===attempt.vacancyId?1:0
      const fill=placed&&e.id===updated.employerId&&v.id===updated.vacancyId?1:0
      if(release===fill)return v
      const seats=Math.max(0,v.seats+release-fill)
      return {...v,seats,open:seats>0&&(v.open||v.seats===0)}
    })
    return {...e,vacancies}
  }):store.employers
  const person=byPerson(store,attempt.candidateKey)
  const other=store.placementAttempts.filter(record=>record.candidateKey===person.key&&record.id!==attempt.id)
  const latest=other.slice().sort((a,b)=>b.date.localeCompare(a.date))[0]
  const isCurrent=person.interview===attempt.date&&person.employer===attempt.employerId&&(!latest||latest.date<=attempt.date)
  const base=saved?.placementBefore
  const underlyingPlacement=other.filter(item=>item.outcome==='Placed').sort((a,b)=>b.date.localeCompare(a.date))[0]
  const wasJoining=oldPlaced&&person.joining===attempt.date&&person.employer===attempt.employerId
  const wasOffer=(oldPlaced||attempt.outcome==='Offer received')&&person.offer===attempt.date
  const preserveJoin=person.joining&&!wasJoining&&(!placed||person.joining>values.date)
  const restoredJoining=underlyingPlacement?.date??base?.joining??''
  const replacementState={
    ...(isCurrent?{employer:employer.id,vacancy:updated.vacancyId,role:updated.role,interview:updated.date,interviewResult:outcome}:{}),
    ...(!preserveJoin&&(isCurrent&&placed||wasJoining)?{joining:placed?values.date:restoredJoining,
      verified:placed?values.date:underlyingPlacement?.date??base?.verified??'',salary:placed?updated.income:underlyingPlacement?.income??base?.salary,
      nextFollow:placed?month(values.date,1):base?.nextFollow??(restoredJoining?month(restoredJoining,1):'')}:{}),
    ...(isCurrent&&(placed||outcome==='Offer received')?{offer:values.date}:wasOffer?{offer:base?.offer??underlyingPlacement?.date??''}:{}),
  }
  const activity=person.events.find(item=>item.id===saved?.eventId)
  const events=activity?person.events.map(item=>item===activity?{...item,date:updated.date,label:'Placement appearance · '+outcome,note:updated.nextStep}:item):person.events
  return {...replacePerson(store,{...person,...replacementState,events}),employers,placementAttempts:store.placementAttempts.map(item=>item.id===attempt.id?updated:item)}
}

function withBatch(store:Store,next:Batch){
  return {...store,batches:store.batches.map(batch=>batch.id===next.id?next:batch)}
}

export function applyWorkflowForm(store:Store,kind:Exclude<WorkflowKind,'attendance'>,input:Record<string,string>,ref?:RecordRef,saved?:SavedDetails,changed:string[]=[]):WorkflowChange{
  const action=workflowAction(kind)
  const values={...input}
  let next:Store, record:RecordRef, name:string, publicId:string, summary:SummaryPart[]=[]
  let details:SavedDetails={...saved,values}
  let editing=Boolean(ref)

  if(kind==='batch'){
    const before=ref?byBatch(store,ref.id):undefined
    if(!before)next=action.apply(store,values)
    else{
      if(values.end<values.start)throw Error('The planned end date must be on or after the start date.')
      const occupied=store.people.filter(person=>person.batch===before.id&&hasEnrollment(person)).length
      if(Number(values.seats)<occupied)throw Error('Batch size cannot be smaller than the current enrolment.')
      const sessions=before.start!==values.start&&before.sessions.every(session=>session.status==='Planned')&&!before.attendanceSheets?.length
        ? sessionsForBatch(before.id,values.start):before.sessions
      const updated={...before,centre:values.centre,project:values.project,start:values.start,end:values.end,seats:Number(values.seats),sessions}
      next={...withBatch(store,updated),people:store.people.map(person=>person.batch===before.id?{...person,centre:updated.centre,project:updated.project}:person)}
    }
    const batch=before?byBatch(next,before.id):next.batches.at(-1)??unavailable()
    record={kind,id:batch.id};name=batch.centre;publicId=batch.id
    summary=[batch.start,batch.project]
  }else if(kind==='completion'){
    if(ref&&!saved)return unavailable()
    const previous=saved?.values
    if(previous&&ref)Object.assign(values,{record:previous.record,mode:previous.mode,session:previous.session,module:previous.module})
    const batch=byBatch(store,values.record)
    const targets=ref?saved?.sessions??[]:batch.sessions.filter(session=>values.mode==='Module'?session.module===values.module&&session.status!=='Completed':session.id===values.session).map(session=>session.id)
    const existing=saved&&ref?withBatch(store,{...batch,sessions:pendingSessions(batch,saved)}):store
    const applied=byBatch(action.apply(existing,values),batch.id)
    next=withBatch(store,{...batch,sessions:batch.sessions.map(session=>targets.includes(session.id)?applied.sessions.find(item=>item.id===session.id)??session:session),
      events:ref?batch.events.map(item=>item.id===saved?.eventId?{...item,date:values.date,note:values.note}:item):applied.events})
    details={values,sessions:targets,eventId:saved?.eventId??applied.events.at(-1)?.id}
    record=ref??{kind,id:batch.id+'|'+(values.mode==='Module'?values.module:values.session)}
    name=batch.centre;publicId=batch.id
    const session=batch.sessions.find(item=>item.id===values.session)
    summary=[values.mode==='Module'?values.module:{label:'Day {day}',value:session?.day??''},values.status||'Completed']
  }else if(kind==='enrollment'||kind==='readiness'){
    const person=byPerson(store,ref?.id??values.record)
    values.record=person.key
    if(kind==='readiness'){
      if(!hasEnrollment(person))throw Error('Enroll the candidate before recording this update.')
      if(!ref&&(!values.batch||values.batch!==person.batch))throw Error('Choose a candidate from the selected batch.')
      values.batch=person.batch
    }
    if(kind==='enrollment'&&ref){
      if(!hasEnrollment(person))throw Error('Enroll the candidate before recording this update.')
      if(!/^\d{4}-\d{2}-\d{2}$/.test(values.date)||values.date<person.registered||values.date>AS_OF)throw Error('Choose a valid enrolment date.')
      values.batch=person.batch
      next=replacePerson(store,{...person,enrolled:values.date})
    }else next=action.apply(store,values)
    const eventId=saved?.eventId??(kind==='readiness'?person.events.findLast(item=>item.label===action.title)?.id:undefined)
    if(eventId){
      const p=byPerson(next,person.key)
      next=replacePerson(next,{...p,events:person.events.map(item=>item.id===eventId?{...item,date:values.date,note:values.note}:item)})
    }
    details={values,eventId:eventId??byPerson(next,person.key).events.at(-1)?.id}
    record={kind,id:person.key};name=person.name;publicId=candidateNumber(byPerson(next,person.key))
    summary=[values.batch,kind==='readiness'?values.readinessDecision:values.date]
  }else if(kind==='placement'){
    const before=ref?byPlacement(store,ref.id):undefined
    const person=byPerson(store,before?.candidateKey??values.record)
    if(!hasEnrollment(person))throw Error('Enroll the candidate before recording this update.')
    if(before){
      values.record=person.key
      next=editPlacement(store,before,values,saved)
    }else{
      const applied=action.apply(store,values)
      const ids=new Set(applied.placementAttempts.map(item=>item.id))
      next={...applied,placementAttempts:[...applied.placementAttempts,...store.placementAttempts.filter(item=>!ids.has(item.id))]}
    }
    const placement=before??next.placementAttempts.find(item=>!store.placementAttempts.some(previous=>previous.id===item.id))??unavailable()
    details={values,placementBefore:saved?.placementBefore??(before?undefined:placementState(person)),eventId:saved?.eventId??(before?undefined:byPerson(next,person.key).events.at(-1)?.id)}
    record={kind,id:placement.id};name=person.name;publicId=candidateNumber(person)
    summary=[values.role,values.placementOutcome]
  }else if(kind==='followup'){
    const existing=ref?followupFor(store,ref.id):undefined
    const person=existing?.person??byPerson(store,values.record)
    const milestone=MILESTONES.find(item=>String(item)===values.milestone)??unavailable()
    const prior=existing?.followup??person.followups[milestone]
    if(existing&&milestone!==existing.milestone&&person.followups[milestone])throw Error('A follow-up already exists for this milestone.')
    values.record=person.key
    const basis={...person,followups:{...person.followups}}
    if(existing&&existing.milestone!==milestone)delete basis.followups[existing.milestone]
    next=action.apply(replacePerson(store,basis),values)
    const candidate=byPerson(next,person.key)
    const followup=candidate.followups[milestone]??unavailable()
    if(prior)next=replacePerson(next,{...candidate,followups:{...candidate.followups,[milestone]:{...followup,id:prior.id}}})
    editing=Boolean(prior)
    record={kind,id:person.key+'|'+(prior?.id??followup.id)};name=person.name;publicId=candidateNumber(person)
    summary=[{label:'Milestone',value:milestone},values.state]
  }else{
    next=action.apply(store,values)
    const employer=next.employers.at(-1)??unavailable()
    record={kind,id:employer.id};name=employer.name;publicId=employer.id
    summary=[employer.location]
  }
  return {store:next,record,name,publicId,summary:summary.filter(Boolean),saved:details,changed,editing}
}
