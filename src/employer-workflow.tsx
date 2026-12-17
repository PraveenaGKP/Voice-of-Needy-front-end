import {candidateNumber,hasEnrollment} from './registration'
import {useState} from 'react'
import type {ReactNode} from 'react'
import {ACTIONS} from './actions'
import {ActionForm} from './components'
import {AS_OF,DISABILITIES,DISTRICTS,JOBS,current,day,event,id} from './data'
import type {Employer,Event,Store,Vacancy} from './data'
import type {Scope} from './metrics'
import {useLanguage} from './i18n'
import {workflowAction} from './workflow-operations'
import type {WorkflowChange} from './workflow-register'

type EmployerEvent=Event&{next?:string;location?:string;role?:string}
type VacancyDraft=Omit<Vacancy,'seats'>&{seats:string;closeReason?:string}
type Section='Status'|'Vacancies'|'Engagement and feedback'|'Interviews and placement drives'|'Candidate mapping'
type Mapping={record:string;vacancy:string;date:string;fit:string;note:string}
type EmployerDraft={
  status?:{active:boolean;reason:string};
  vacancies?:VacancyDraft[];
  engagements?:EmployerEvent[];
  feedback?:EmployerEvent[];
  drives?:EmployerEvent[];
  mapping?:Mapping;
}

class EmployerSectionError extends Error{
  constructor(readonly section:Section,message:string){super(message)}
}
const ensure=(condition:unknown,section:Section,message:string)=>{if(!condition)throw new EmployerSectionError(section,message)}
const validDate=(date:string)=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date
const modes=['Call','Email','Site visit','Placement drive']

const employerEvents=(employer:Employer,label:string)=>employer.events.filter(item=>item.label===label) as EmployerEvent[]
const drivesFor=(employer:Employer)=>employerEvents(employer,'Placement drive scheduled').map(drive=>{
  if(drive.location!==undefined)return drive
  const [location='',...remaining]=(drive.note??'').split(' · ')
  return {...drive,location,note:remaining.join(' · ')}
})
const blankMapping:Mapping={record:'',vacancy:'',date:AS_OF,fit:'',note:''}

export function reviseEmployer(store:Store,employer:Employer,basic:Record<string,string>,draft:EmployerDraft):WorkflowChange{
  if(!basic.company||!DISTRICTS.includes(basic.location)||!validDate(basic.next))throw Error('Complete all required fields.')
  if(store.employers.some(item=>item.id!==employer.id&&item.name.toLowerCase()===basic.company.toLowerCase()))throw Error('A fictional employer with this name already exists.')
  const changed:string[]=[]
  const change=(label:string,before:unknown,after:unknown)=>{if(before!==after&&!changed.includes(label))changed.push(label)}
  const creator=employer.events.find(item=>['Employer added','Engagement context'].includes(item.label))
  const savedContext=creator?.note??''
  change('Fictional company name',employer.name,basic.company)
  change('Location',employer.location,basic.location)
  change('Next action date',employer.next,basic.next)
  change('Engagement context',savedContext,basic.note)
  const next:Employer={...employer,name:basic.company,location:basic.location,next:basic.next,
    events:employer.events.map(item=>item.id===creator?.id?{...item,note:basic.note}:item),
  }
  if(!creator&&basic.note)next.events=[...next.events,event('Engagement context',AS_OF,basic.note)]
  if(draft.status&&draft.status.active!==employer.active){
    ensure(draft.status.reason.trim(),'Status','Give a reason for changing the employer status.')
    next.active=draft.status.active
    next.events=[...next.events,event('Change employer status',AS_OF,draft.status.reason.trim())]
    changed.push('Status','Reason')
  }
  const trim=(value:string|undefined)=>value?.trim()??''
  if(draft.vacancies){
    next.vacancies=draft.vacancies.map(row=>{
      const old=employer.vacancies.find(item=>item.id===row.id)
      const seats=Number(row.seats)
      const draftLabels:{[K in keyof Vacancy]:string}={id:'Vacancy',role:'Role',location:'Role location',seats:'Open positions',closes:'Closing date',access:'Accessibility considerations',considered:'Disability type considered',open:'Vacancy status'}
      const vacancy={id:row.id,role:row.role,location:row.location,seats,closes:row.closes,access:trim(row.access),considered:row.considered,open:row.open,...(trim(row.closeReason)?{closeReason:trim(row.closeReason)}:{})}
      const altered=!old||Object.keys(draftLabels).some(key=>old[key as keyof Vacancy]!==vacancy[key as keyof Vacancy])
      if(altered){
        ensure(row.role&&row.location&&row.seats!==''&&Number.isInteger(seats)&&seats>=0&&seats<=500&&validDate(row.closes)&&row.considered&&trim(row.access),'Vacancies','Complete each vacancy field and enter 0–500 open positions.')
        if(old?.open&&!row.open){
          ensure(trim(row.closeReason),'Vacancies','Enter a reason for closing the vacancy.')
          next.events=[...next.events,event('Close vacancy',AS_OF,trim(row.closeReason))]
          if(!changed.includes('Closure reason'))changed.push('Closure reason')
        }
        if(!old)changed.push('Vacancy added')
        else for(const [key,label] of Object.entries(draftLabels))change(label,old[key as keyof Vacancy],vacancy[key as keyof Vacancy])
      }
      return altered?vacancy:old
    })
  }

  const saveEvents=(rows:EmployerEvent[]|undefined,previous:EmployerEvent[],validate:(row:EmployerEvent)=>void,added:string,labels:Partial<Record<keyof EmployerEvent,string>>)=>{
    if(!rows)return
    return rows.map(row=>{
      const update={...row,note:trim(row.note),...(row.location!==undefined?{location:trim(row.location)}:{})}
      const old=previous.find(item=>item.id===row.id)
      const fields=Object.keys(labels) as (keyof EmployerEvent)[]
      if(old&&fields.every(key=>old[key]===update[key]))return old
      validate(update)
      if(!old){if(!changed.includes(added))changed.push(added)}
      else for(const key of fields)change(labels[key]!,old[key],update[key])
      if(update.next&&update.next!==old?.next&&basic.next===employer.next)next.next=update.next
      return update
    })
  }
  const engagements=saveEvents(draft.engagements,employer.engagements,item=>{
    ensure(validDate(item.date)&&item.date<=AS_OF&&modes.includes(item.label)&&item.note&&item.next&&validDate(item.next)&&item.next>=item.date,'Engagement and feedback','Enter an engagement date, contact mode, outcome and valid next action date.')
  },'Engagement added',{date:'Date',label:'Contact mode',note:'Outcome',next:'Next action date'})
  if(engagements)next.engagements=engagements
  const feedback=saveEvents(draft.feedback,employerEvents(employer,'Record employer feedback'),item=>{
    ensure(validDate(item.date)&&item.date<=AS_OF&&item.note,'Engagement and feedback','Enter a date and feedback.')
  },'Employer feedback added',{date:'Date',note:'Employer feedback'})
  const drives=saveEvents(draft.drives,drivesFor(employer),item=>{
    ensure(validDate(item.date)&&trim(item.location)&&item.role&&item.note,'Interviews and placement drives','Enter the drive date, location, role and interview details.')
  },'Placement drive added',{date:'Drive date',location:'Drive location',role:'Role',note:'Interview details'})
  if(feedback||drives){
    next.events=next.events.filter(item=>!(feedback&&item.label==='Record employer feedback'||drives&&item.label==='Placement drive scheduled'))
    next.events.push(...feedback??[],...drives??[])
    if(drives&&basic.next===employer.next){
      const previous=drivesFor(employer)
      const last=drives.findLast(item=>item.date!==previous.find(old=>old.id===item.id)?.date)
      if(last)next.next=last.date
    }
  }

  let updated={...store,employers:store.employers.map(item=>item.id===next.id?next:item)}
  if(draft.mapping&&Object.entries(draft.mapping).some(([key,value])=>value!==blankMapping[key as keyof Mapping])){
    try{
      const {record,vacancy,date,fit,note}=draft.mapping
      ensure(record&&vacancy&&validDate(date)&&fit&&trim(note),'Candidate mapping','Complete all required fields.')
      updated=ACTIONS.Employers.find(action=>action.title==='Map candidate to vacancy')!.apply(updated,{record,employer:next.id,vacancy,date,fit,note:trim(note)})
      changed.push('Candidate mapping')
    }catch(error){
      throw new EmployerSectionError('Candidate mapping',error instanceof Error?error.message:'The record could not be saved. Try again.')
    }
  }
  return {store:updated,record:{kind:'employer',id:employer.id},name:next.name,publicId:next.id,summary:[next.location],changed,editing:true}
}

function SectionPanel({title,open,onOpen,error,children}:{title:Section;open:boolean;onOpen:(value:boolean)=>void;error?:string;children:()=>ReactNode}){
  const {tx}=useLanguage()
  const [loaded,setLoaded]=useState(false)
  return <details className="employer-edit-section" open={open} onToggle={event=>{
    const next=event.currentTarget.open
    if(next)setLoaded(true)
    onOpen(next)
  }}>
    <summary>{tx(title)}</summary>
    {(loaded||open)&&<div className="employer-section-content">
      {error&&<p className="inline-error" role="alert">{tx(error)}</p>}
      {children()}
    </div>}
  </details>
}

function EditorField({label,value,change,options,type='text',multiline=false}:{label:string;value:string;change:(value:string)=>void;options?:readonly ({value:string;label:string}|string)[];type?:string;multiline?:boolean}){
  const {tx}=useLanguage()
  return <label className="form-field">{tx(label)}{options
      ?<select aria-label={tx(label)} value={value} onChange={event=>change(event.target.value)}><option value="">{tx('Select an option')}</option>{options.map(option=>{
        const item=typeof option==='string'?{value:option,label:option}:option
        return <option key={item.value} value={item.value}>{tx(item.label)}</option>
      })}</select>
      :multiline?<textarea aria-label={tx(label)} rows={2} value={value} onChange={event=>change(event.target.value)}/>
      :<input aria-label={tx(label)} type={type} value={value} onChange={event=>change(event.target.value)}/>}</label>
}

export function EmployerEditForm({store,scope,employer,close,save}:{store:Store;scope:Scope;employer:Employer;close:()=>void;save:(update:(current:Store)=>WorkflowChange)=>Promise<void>}){
  const {tx}=useLanguage()
  const [draft,setDraft]=useState<EmployerDraft>({})
  const [expanded,setExpanded]=useState<Partial<Record<Section,boolean>>>({})
  const [error,setError]=useState<{section:Section;message:string}>()
  const set=<K extends keyof EmployerDraft>(key:K,value:EmployerDraft[K])=>{setDraft(old=>({...old,[key]:value}));setError(undefined)}
  const original=workflowAction('employer')
  const action={...original,fields:(s:Store,sc:Scope,values:Record<string,string>)=>[
    {key:'employerId',label:'Employer ID',readOnly:true,value:employer.id},
    ...original.fields(s,sc,values),
  ]}
  const defaults={company:employer.name,location:employer.location,next:employer.next,note:employer.events.find(event=>['Employer added','Engagement context'].includes(event.label))?.note??''}
  const section=(title:Section,children:()=>ReactNode)=><SectionPanel title={title} open={Boolean(expanded[title])} onOpen={open=>setExpanded(previous=>previous[title]===open?previous:{...previous,[title]:open})} error={error?.section===title?error.message:undefined}>{children}</SectionPanel>

  function vacancyRows(){
    const vacancies:VacancyDraft[]=draft.vacancies??employer.vacancies.map(item=>({...item,seats:String(item.seats)}))
    const change=(id:string,patch:Partial<VacancyDraft>)=>set('vacancies',vacancies.map(item=>item.id===id?{...item,...patch}:item))
    return <>
      {vacancies.map((item,index)=><div key={item.id} className="employer-section-record" role="group" aria-label={tx('Vacancy')+' '+(index+1)}>
        <EditorField label="Role" options={JOBS} value={item.role} change={role=>change(item.id,{role})}/>
        <EditorField label="Role location" options={DISTRICTS} value={item.location} change={location=>change(item.id,{location})}/>
        <EditorField label="Open positions" type="number" value={item.seats} change={seats=>change(item.id,{seats})}/>
        <EditorField label="Closing date" type="date" value={item.closes} change={closes=>change(item.id,{closes})}/>
        <EditorField label="Disability type considered" options={DISABILITIES} value={item.considered} change={considered=>change(item.id,{considered})}/>
        <EditorField label="Accessibility considerations" value={item.access} change={access=>change(item.id,{access})}/>
        {item.open?<button className="button secondary" type="button" onClick={()=>change(item.id,{open:false})}>{tx('Close vacancy')}</button>
          :<><span>{tx('Closed')}</span>{employer.vacancies.find(old=>old.id===item.id)?.open&&<>
            <EditorField label="Closure reason" value={item.closeReason??''} change={closeReason=>change(item.id,{closeReason})}/>
            <button className="button secondary" type="button" onClick={()=>change(item.id,{open:true,closeReason:undefined})}>{tx('Undo closure')}</button>
          </>}</>}
      </div>)}
      <button type="button" className="button secondary" onClick={()=>set('vacancies',[...vacancies,{id:id('VAC'),role:'',location:employer.location,seats:'3',closes:day(AS_OF,30),access:'',considered:'',open:true}])}>{tx('Add vacancy')}</button>
    </>
  }

  function eventRows(kind:'engagements'|'feedback'|'drives'){
    const drive=kind==='drives', engagement=kind==='engagements'
    const rows=draft[kind]??(drive?drivesFor(employer):engagement?employer.engagements:employerEvents(employer,'Record employer feedback')) as EmployerEvent[]
    const label=drive?'Placement drive':engagement?'Engagement':'Employer feedback'
    const add=drive?'Add placement drive':engagement?'Add engagement':'Add employer feedback'
    const change=(id:string,patch:Partial<EmployerEvent>)=>set(kind,rows.map(row=>row.id===id?{...row,...patch}:row))
    return <><h3 className="form-section-title">{tx(label)}</h3>
      {rows.map((row,index)=><div key={row.id} className="employer-section-record" role="group" aria-label={tx(label)+' '+(index+1)}>
        <EditorField label={drive?'Drive date':'Date'} type="date" value={row.date} change={date=>change(row.id,{date})}/>
        {engagement&&<>
          <EditorField label="Contact mode" options={modes} value={row.label} change={label=>change(row.id,{label})}/>
          <EditorField label="Next action date" type="date" value={row.next??''} change={next=>change(row.id,{next})}/>
        </>}
        {drive&&<>
          <EditorField label="Drive location" value={row.location??''} change={location=>change(row.id,{location})}/>
          <EditorField label="Role" options={JOBS} value={row.role??''} change={role=>change(row.id,{role})}/>
        </>}
        <EditorField label={drive?'Interview details':engagement?'Outcome':'Employer feedback'} multiline value={row.note??''} change={note=>change(row.id,{note})}/>
      </div>)}
      <button type="button" className="button secondary" onClick={()=>set(kind,[...rows,{id:id('EV'),date:drive?day(AS_OF,14):AS_OF,
        label:drive?'Placement drive scheduled':engagement?'Call':'Record employer feedback',note:'',
        ...(drive?{location:employer.location,role:''}:engagement?{next:day(AS_OF,7)}:{}),
      }])}>{tx(add)}</button>
    </>
  }

  return <ActionForm action={action} store={store} scope={scope} close={close} defaults={defaults} commit={async values=>{
    setError(undefined)
    try{await save(currentStore=>reviseEmployer(currentStore,currentStore.employers.find(item=>item.id===employer.id)??employer,values,draft))}
    catch(error){
      if(error instanceof EmployerSectionError){
        setExpanded(state=>({...state,[error.section]:true}))
        setError({section:error.section,message:error.message})
      }
      throw error
    }
  }}>
    {section('Status',()=>{
      const status=draft.status??{active:employer.active,reason:''}
      return <>
        <EditorField label="Employer status" options={['Active','Inactive']} value={status.active?'Active':'Inactive'} change={value=>{if(value)set('status',{...status,active:value==='Active'})}}/>
        {status.active!==employer.active&&<EditorField label="Reason" multiline value={status.reason} change={reason=>set('status',{...status,reason})}/>}
      </>
    })}
    {section('Vacancies',vacancyRows)}
    {section('Engagement and feedback',()=> <>{eventRows('engagements')}{eventRows('feedback')}</>)}
    {section('Interviews and placement drives',()=>eventRows('drives'))}
    {section('Candidate mapping',()=>{
      const value=draft.mapping??blankMapping
      const change=(patch:Partial<Mapping>)=>set('mapping',{...value,...patch})
      const vacancies=(draft.vacancies??employer.vacancies).filter(item=>current({...item,seats:Number(item.seats)}))
      return <>
        <EditorField label="Candidate" options={store.people.filter(person=>hasEnrollment(person)&&person.ready&&!person.joining).map(person=>({value:person.key,label:person.name+' · '+candidateNumber(person)}))} value={value.record} change={record=>change({record})}/>
        <EditorField label="Current vacancy" options={vacancies.map(item=>({value:item.id,label:item.role+' · '+item.location}))} value={value.vacancy} change={vacancy=>change({vacancy})}/>
        <EditorField label="Date" type="date" value={value.date} change={date=>change({date})}/>
        <EditorField label="Skills, preference, location and access reviewed" options={['Confirmed suitable']} value={value.fit} change={fit=>change({fit})}/>
        <EditorField label="Matching rationale" multiline value={value.note} change={note=>change({note})}/>
      </>
    })}
  </ActionForm>
}
