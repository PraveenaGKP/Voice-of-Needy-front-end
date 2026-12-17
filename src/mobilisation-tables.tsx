import {useState} from 'react'
import {Download,Plus} from 'lucide-react'
import {MOBILISATION_CSV_HEADER} from './actions'
import type {Action,FormField} from './actions'
import {ActionForm,Table} from './components'
import type {RecordRow} from './components'
import {CONTACT_OUTCOMES,DISABILITIES,DISTRICTS,EDUCATION,GENDERS,MOBILISERS,SOURCES,day,fmtDate} from './data'
import type {Store} from './data'
import {useLanguage} from './i18n'
import type {Scope} from './metrics'
import {DEMO_USER,indiaDate,indiaTime,importAction,mobilisationAction,previousFollowups,registrationAction} from './mobilisation-register'
import type {Command,EntryType,RegisterState} from './mobilisation-register'
import {candidateAliases,candidateNumber,hasEnrollment,mobilisationId} from './registration'
import {mobilisationRecords} from './records'
import {needsOutreachFollowup,noReadyCandidates,readyForRegistration,registrationReadiness,registrationSteps} from './mobilisation-rules'

export type CandidateEditor={kind:Command['kind'];id?:string;eligible?:string[]}
type OpenEditor=(editor:CandidateEditor)=>void

const mobilisationEdit:Action={
  title:'Edit mobilisation record',
  fields:(store,_scope,values)=>{
    const today=indiaDate()
    const registered=store.people.find(p=>p.key===values.record)?.registered
    const assignedMax=registered&&registered<today?registered:today
    const followup=needsOutreachFollowup(values.contactOutcome)
    const contactRequired=Boolean(values.contactOutcome||values.contactDate||values.next||values.note)
    const list=(key:string,label:string,options:FormField['options'],optional=false):FormField=>({key,label,options,optional})
    return [
      {key:'name',label:'Candidate name',readOnly:true,section:'Candidate details'},
      {key:'phone',label:'Phone number',readOnly:true,optional:true},
      {key:'mobilisationId',label:'Mobilisation ID',readOnly:true},
      list('mobiliser','Mobiliser',MOBILISERS,true),
      {key:'date',label:'Assigned date',type:'date',max:assignedMax,hint:assignedMax===today?'Choose today or an earlier date.':'Choose the registration date or earlier.'},
      list('education','Education',EDUCATION,true),
      list('district','District',DISTRICTS,true),
      list('gender','Gender',GENDERS,true),
      list('disability','Type of disability',DISABILITIES,true),
      list('source','Mobilisation source',SOURCES,true),
      list('documents','Documents status',['Verified','Pending']),
      list('duplicate','Possible duplicate',['Yes','No']),
      {...list('contactOutcome','Contact response',CONTACT_OUTCOMES,true),section:'Follow-up'},
      {key:'contactDate',label:'Contact date',type:'date',optional:!contactRequired,value:values.contactOutcome?today:undefined,min:values.date,max:today,hint:'Choose the assigned date or later, up to today.'},
      {key:'next',label:'Next follow-up date',type:'date',optional:!followup,min:values.contactDate||(values.contactOutcome?today:values.date),hint:followup?'Required for this response. Choose the contact date or later.':'Optional. Choose the contact date or later.'},
      {key:'note',label:'Notes',type:'textarea',optional:true},
    ]
  },
  apply:store=>store,
}

export function CandidateRecordForm({editor,store,scope,register,readOnly,close,save}:{editor:CandidateEditor;store:Store;scope:Scope;register:RegisterState;readOnly:boolean;close:()=>void;save:(command:Command)=>Promise<void>}){
  const {tx}=useLanguage()
  const person=store.people.find(p=>p.key===editor.id)
  const action=editor.kind==='edit-mobilisation'?mobilisationEdit:editor.kind==='add'?mobilisationAction:editor.kind==='import'?importAction:registrationAction
  const changes=person?register[person.key]:undefined
  const outreach=changes?.outreach??person
  const editingOutreach=action===mobilisationEdit&&person&&outreach
  const today=indiaDate()
  const defaults:Record<string,string>|undefined=editingOutreach?{
    record:person.key,name:outreach.name,phone:outreach.phone,mobilisationId:mobilisationId(person),mobiliser:outreach.mobiliser,
    date:outreach.contacted,education:outreach.education,district:outreach.district,gender:outreach.gender,
    disability:outreach.disability,source:outreach.source,
    documents:person.checks['Documents verified']?'Verified':'Pending',duplicate:outreach.duplicate?'Yes':'No',
  }:editor.kind==='add'?{date:today}:person?{record:person.key,...(person.registration?{dob:person.registration.dateOfBirth}:{})}:undefined
  const options=person?[person]:scope.people.filter(p=>readyForRegistration(p)&&editor.eligible?.includes(p.key))
  const followups=editingOutreach?previousFollowups(person,changes):[]
  const lastContact=followups.find(item=>item.response)
  return <ActionForm fieldFeedback action={action} store={store} scope={{...scope,people:options}} defaults={defaults}
    lockedCandidate={editor.kind==='edit-registration'} readOnly={readOnly} close={close}
    formSummary={editingOutreach?values=>{
      const outcome=values.contactOutcome&&(!lastContact||values.contactDate>=lastContact.date)?values.contactOutcome:person.contactOutcome
      const {visit,documents}=registrationSteps(outcome,values.documents==='Verified')
      return <section className="registration-checklist" aria-live="polite"><strong>{tx('Ready for registration?')}</strong>
        <ul><li>{tx('Interested, registration visit planned')} · {tx(visit?'Done':'Pending')}</li>
          <li>{tx('Documents verified')} · {tx(documents?'Done':'Pending')}</li></ul>
      </section>
    }:editor.kind==='register'&&!options.length?()=> <p>{tx(noReadyCandidates)}</p>:undefined}
    commit={values=>save({kind:editor.kind,values:{...values,...(person?{record:person.key}:{})},eligible:editor.eligible})}>
    {editingOutreach&&<section className="mobilisation-history" aria-label={tx('Earlier follow-ups')}>
      <h3 className="form-section-title">{tx('Earlier follow-ups')}</h3>
      {followups.length?<ul>{followups.map(item=><li key={item.id}>
        <strong>{fmtDate(item.date)}{item.response?' · '+tx(item.response):''}</strong>
        {item.next&&<p>{tx('Next follow-up date')} · {fmtDate(item.next)}</p>}
        {item.note&&<p>{item.note}</p>}
      </li>)}</ul>:<p>{tx('No earlier follow-ups')}</p>}
    </section>}
  </ActionForm>
}

const makeColumns=(fields:[string,string][])=>fields.map(([key,label])=>({key,label}))
export function MobilisationTables({scope,store,register,open,notify,canEdit,storageError}:{scope:Scope;store:Store;register:RegisterState;open:OpenEditor;notify:(message:string)=>void;canEdit:boolean;storageError:boolean}){
  const {tx}=useLanguage()
  const [mobiliser,setMobiliser]=useState('')
  const [month,setMonth]=useState('')
  const [search,setSearch]=useState('')
  const months=[...new Set(scope.people.map(p=>p.contacted.slice(0,7)))].sort().reverse()
  const matches=(p:Scope['people'][number])=>(!mobiliser||p.mobiliser===mobiliser)&&(!month||p.contacted.startsWith(month))&&(!search.trim()||candidateAliases(p).some(value=>value.toLowerCase().includes(search.trim().toLowerCase())))
  const mobilised=scope.people.filter(p=>!p.registered||Boolean(register[p.key]?.registration?.entered)).map(p=>({...p,name:register[p.key]?.outreach?.name??p.name,phone:register[p.key]?.outreach?.phone??p.phone})).filter(matches)
  const registeredPeople=scope.people.filter(p=>Boolean(p.registered)).filter(matches)
  const list=(registered:boolean)=>{
    const candidates=registered?registeredPeople:mobilised
    const targetKind=registered?'edit-registration':'edit-mobilisation'
    const table=mobilisationRecords(candidates,scope,store,detail=>open({kind:targetKind,id:detail.id}))
    const indexed=new Map(candidates.map(p=>[p.key,p]))
    return {
      columns:registered?[...table.columns.flatMap(c=>c.key==='registrationId'?[c,{key:'candidateId',label:'Candidate ID'}]:[c]),{key:'registeredDate',label:'Registration date'}]
        :table.columns.filter(c=>!['registrationId','registration','centre','batch'].includes(c.key)).map(c=>c.key==='ready'?{...c,className:'registration-readiness-cell'}:c),
      rows:table.rows.map(row=>{
        const person=indexed.get(row.id)!
        const waiting=tx('Not enrolled yet')
        const values=registered?{...row.values,candidateId:candidateNumber(person)||waiting,registeredDate:person.registered,
          ...(!hasEnrollment(person)?{centre:waiting,batch:waiting}:{})}:{...row.values,ready:registrationReadiness(person)}
        return {...row,values,edit:canEdit?row.open:undefined}
      }),
    }
  }
  const mobilisation=list(false)
  const registered=list(true)
  const download=()=>{
    const csv=MOBILISATION_CSV_HEADER.join(',')+'\r\nDEMO-001,Demo Candidate,9000000000,'+indiaDate()+',Secondary'
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}))
    const link=document.createElement('a');link.href=url;link.download='vnf-monthly-mobilisation-template.csv';link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
    notify('Monthly mobilisation template downloaded.')
  }
  return <>
    {storageError&&<p className="inline-error" role="alert">{tx('The candidate register could not be loaded.')}</p>}
    <div className="record-filters">
      <label>{tx('Mobiliser')}<select value={mobiliser} onChange={e=>setMobiliser(e.target.value)}><option value="">{tx('All mobilisers')}</option>{MOBILISERS.map(m=><option key={m}>{m}</option>)}</select></label>
      <label>{tx('Month')}<select value={month} onChange={e=>setMonth(e.target.value)}><option value="">{tx('All months')}</option>{months.map(m=><option value={m} key={m}>{new Intl.DateTimeFormat(undefined,{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01'))}</option>)}</select></label>
      <label>{tx('Candidate name or ID')}<input value={search} onChange={e=>setSearch(e.target.value)} placeholder={tx('Search candidate')}/></label>
    </div>
    <Table title="2.10 Mobilised candidates" {...mobilisation} hideStatus showEdit={canEdit} notify={notify} action={canEdit?<div className="page-actions">
      <button className="button secondary" onClick={()=>open({kind:'add'})}><Plus size={15}/> {tx('Add candidate')}</button>
      <button className="button primary" onClick={()=>open({kind:'import'})}>{tx('Import mobilisation list')}</button>
      <button className="button secondary" onClick={download}><Download size={15}/> {tx('Download monthly template')}</button>
    </div>:undefined}/>
    <Table title="2.11 Registered candidates" {...registered} hideStatus showEdit={canEdit} notify={notify} action={canEdit?<button className="button primary" onClick={()=>open({kind:'register',eligible:mobilised.filter(readyForRegistration).map(person=>person.key)})}>{tx('Register candidate')}</button>:undefined}/>
    <CandidateRegister store={store} register={register} open={open} canEdit={canEdit} notify={notify}/>
  </>
}

function CandidateRegister({store,register,open,canEdit,notify}:{store:Store;register:RegisterState;open:OpenEditor;canEdit:boolean;notify:(message:string)=>void}){
  const {tx,language}=useLanguage()
  const [period,setPeriod]=useState<'Today'|'Last 7 days'|'All'>('Today')
  const [type,setType]=useState<EntryType|''>('')
  const today=indiaDate()
  const first=period==='Today'?today:day(today,-6)
  const rows=store.people.flatMap(person=>{
    const candidate=register[person.key]
    const types:EntryType[]=person.registered?['Mobilisation','Registration']:['Mobilisation']
    return types.flatMap((entryType):RecordRow[]=>{
      const entry=entryType==='Mobilisation'?candidate?.mobilisation:candidate?.registration
      const entered=entry?.entered
      const edited=entry?.edited
      const date=entered?indiaDate(new Date(entered.at)):''
      if(type&&entryType!==type||period!=='All'&&(!date||date<first||date>today))return []
      const edit=()=>open({kind:entryType==='Mobilisation'?'edit-mobilisation':'edit-registration',id:person.key})
      return [{id:person.key+'-'+entryType,status:entryType,searchValues:candidateAliases(person),values:{
        date:entered?indiaTime(entered.at,language):tx('Not recorded'),type:tx(entryType),name:entryType==='Mobilisation'?(candidate?.outreach?.name??person.name):person.name,id:mobilisationId(person),
        who:entered?tx(entered.by):tx('Not recorded'),edited:edited?tx(edited.by)+' · '+indiaTime(edited.at,language):tx('Not recorded'),
      },sortValues:{date:entered?.at??'',edited:edited?.at??''},open:edit,edit:canEdit?edit:undefined}]
    })
  }).sort((a,b)=>String(b.sortValues?.date).localeCompare(String(a.sortValues?.date)))
  return <div className="mobilisation-register">
    <p className="drawer-explainer">{tx('Demo user')} · {tx(DEMO_USER)} · {tx('India time (IST)')}</p>
    <Table title="2.12 Mobilisation & Registration Register" rows={rows} columns={makeColumns([
      ['date','Date and time'],['type','Entry type'],['name','Candidate name'],['id','Mobilisation ID'],['who','Entered by'],['edited','Last edited'],
    ])} plainFirst showEdit={canEdit} hideStatus notify={notify} emptyTitle={period==='Today'&&!rows.length?'No entries today':undefined}
      filters={<div className="register-filters">
        <label className="select-control"><select aria-label={tx('Register date filter')} value={period} onChange={e=>setPeriod(e.target.value as typeof period)}>
          {(['Today','Last 7 days','All'] as const).map(option=><option key={option} value={option}>{tx(option)}</option>)}
        </select></label>
        <label className="select-control"><select aria-label={tx('Entry type')} value={type} onChange={e=>setType(e.target.value as typeof type)}>
          <option value="">{tx('All')}</option><option value="Mobilisation">{tx('Mobilisation')}</option><option value="Registration">{tx('Registration')}</option>
        </select></label>
      </div>}/>
  </div>
}
