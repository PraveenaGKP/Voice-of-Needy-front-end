import {candidateNumber} from './registration'
import {useState} from 'react'
import type {FormEvent} from 'react'
import type {AttendanceMark,AttendanceSheet,Batch,Store} from './data'
import {DROPOUT} from './data'
import {FormFooter} from './components'
import {useLanguage} from './i18n'
import {useSave} from './save'
import {attendanceDraft,localToday,previousDropout,rosterFor,saveAttendance} from './training'

const marksByStatus={P:'Present',A:'Absent',D:'Dropout'} as const
const statusKeys=['P','A','D'] as const

export function AttendanceForm({store,batches,initialBatch='',initialSheet,close,save,commit}:{store:Store;batches:Batch[];initialBatch?:string;initialSheet?:AttendanceSheet;close:()=>void;save?:(next:Store,message:string)=>void;commit?:(batch:string,sheet:AttendanceSheet,message:string)=>Promise<void>}){
  const {tx}=useLanguage()
  const {saving,error,setError,run}=useSave()
  const [batchId,setBatchId]=useState(initialBatch)
  const [selectedDay,setSelectedDay]=useState(initialSheet?initialSheet.day===null?'holiday':String(initialSheet.day):'')
  const [date,setDate]=useState(()=>initialSheet?.date??localToday())
  const [marks,setMarks]=useState<Record<string,AttendanceMark>>(()=>initialSheet?.day?attendanceDraft(batches.find(batch=>batch.id===initialBatch)!,initialSheet.day,rosterFor(store,initialBatch)).marks:{})
  const [submitted,setSubmitted]=useState(false)
  const batch=batches.find(item=>item.id===batchId)
  const trainingDay=selectedDay&&selectedDay!=='holiday'?Number(selectedDay):null
  const roster=batch&&trainingDay?rosterFor(store,batch.id):[]

  const load=(nextBatch:string,nextDay:string)=>{
    const selected=batches.find(item=>item.id===nextBatch)
    const draft=selected&&nextDay&&nextDay!=='holiday'?attendanceDraft(selected,Number(nextDay),rosterFor(store,nextBatch)):null
    setBatchId(nextBatch)
    setSelectedDay(nextDay)
    setDate(draft?.date??localToday())
    setMarks(draft?.marks??{})
    setSubmitted(false)
    setError('')
  }
  const update=(key:string,mark:AttendanceMark)=>{
    setMarks(current=>({...current,[key]:mark}))
    setError('')
  }
  const markCandidate=(key:string,status:AttendanceMark['status'])=>{
    const previous=batch&&trainingDay&&previousDropout(batch,key,trainingDay)
    if(status==='D'){
      update(key,previous?{...previous,inherited:true}:marks[key]?.status==='D'?marks[key]:{status:'D'})
      return
    }
    if(previous&&!marks[key]?.reentry&&!window.confirm(tx('Confirm training re-entry for this candidate?')))return
    update(key,previous?{status,reentry:true}:{status})
  }
  const submit=(event:FormEvent)=>{
    event.preventDefault()
    setSubmitted(true)
    if(!batch||!selectedDay){setError('Choose a batch and training day.');return}
    void run(async()=>{
      const sheet={day:trainingDay,date,marks}
      const message=trainingDay
        ? tx('Attendance saved for {batch}, Day {day}').replace('{batch}',batch.id).replace('{day}',String(trainingDay))
        : tx('Holiday saved for {batch}, {date}').replace('{batch}',batch.id).replace('{date}',date)
      if(commit)await commit(batch.id,sheet,message)
      else save?.(saveAttendance(store,batch.id,sheet),message)
    })
  }
  return <form className="action-form" onSubmit={submit} aria-busy={saving}>
    <fieldset className="action-fields" disabled={saving}>
      <label className="form-field">{tx('Batch ID')} *<select required disabled={Boolean(initialSheet)} name="batch" value={batchId} onChange={event=>load(event.target.value,'')}><option value="">{tx('Select an option')}</option>{batches.map(item=><option key={item.id} value={item.id}>{item.id} · {tx(item.centre)}</option>)}</select></label>
      <label className="form-field">{tx('Training day')} *<select required disabled={Boolean(initialSheet)} name="trainingDay" value={selectedDay} onChange={event=>load(batchId,event.target.value)}><option value="">{tx(batch?'Select an option':'Select a batch first')}</option>{Array.from({length:45},(_,i)=><option key={i+1} value={i+1}>{tx('Day {day}').replace('{day}',String(i+1))}</option>)}<option value="holiday">{tx('Holiday')}</option></select></label>
      <label className="form-field">{tx('Date')} *<input required readOnly={initialSheet?.day===null} name="date" type="date" value={date} max={localToday()} onChange={event=>{setDate(event.target.value);setError('')}}/></label>
      {batch&&trainingDay&&<section className="attendance-roster">
        <p>{tx('P = Present, A = Absent, D = Dropout')}</p>
        {!roster.length&&<p>{tx('This batch has no enrolled candidates.')}</p>}
        {roster.map(person=>{
          const mark=marks[person.key]
          const missingReason=mark?.status==='D'&&(!mark.reason?.trim()||mark.reason==='Other'&&!mark.other?.trim())
          const invalid=submitted&&(!mark||missingReason)
          return <div className={'attendance-candidate'+(invalid?' attendance-invalid':'')} key={person.key}>
            <div><strong>{person.name}</strong><small>{candidateNumber(person)}</small>{submitted&&!mark&&<span role="status">{tx('Attendance not marked')}</span>}</div>
            <div className="toggle-field" role="group" aria-label={person.name+' · '+candidateNumber(person)}>
              {statusKeys.map(status=><button key={status} type="button" aria-label={tx(marksByStatus[status])} aria-pressed={mark?.status===status} onClick={()=>markCandidate(person.key,status)}>{mark?.status===status&&<span aria-hidden="true">✓ </span>}{status}</button>)}
            </div>
            {mark?.status==='D'&&(mark.inherited
              ? <p className="attendance-reason">{tx('Reason for dropout')} · {mark.reason==='Other'?mark.other:tx(mark.reason??'')}</p>
              : <div className="attendance-reason">
                <label className="form-field">{tx('Reason for dropout')} *<select aria-required="true" aria-invalid={submitted&&missingReason} value={mark.reason??''} onChange={event=>update(person.key,{status:'D',reason:event.target.value,other:mark.other})}><option value="">{tx('Select an option')}</option>{[...DROPOUT,'Other'].map(reason=><option key={reason} value={reason}>{tx(reason)}</option>)}</select></label>
                {mark.reason==='Other'&&<label className="form-field">{tx('Describe the reason')} *<input value={mark.other??''} aria-required="true" aria-invalid={submitted&&missingReason} onChange={event=>update(person.key,{...mark,other:event.target.value})}/></label>}
              </div>)}
          </div>
        })}
      </section>}
    </fieldset>
    {error&&<p className="inline-error" role="alert">{tx(error)}</p>}
    <FormFooter close={close} saving={saving} label="Save attendance"/>
  </form>
}
