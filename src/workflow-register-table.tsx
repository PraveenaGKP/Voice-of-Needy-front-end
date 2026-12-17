import {useEffect,useState} from 'react'
import {Table} from './components'
import type {Column,RecordRow} from './components'
import {day} from './data'
import type {Store} from './data'
import {candidateAliases,candidateNumber} from './registration'
import {DEMO_USER,indiaDate,indiaTime} from './mobilisation-register'
import {useLanguage} from './i18n'
import {entryTypes,pageEntries,workflowPages} from './workflow-register'
import type {RegisterEntry,SummaryPart,WorkflowKind,WorkflowPage} from './workflow-register'

const titles:Record<WorkflowPage,string>={
  Training:'3.9 Batch/enrollment record register',
  'Employment Readiness':'5.9 Candidates readiness record register',
  'Placement & Retention':'6.17 Placement and follow-up records register',
  Employers:'7.14 Employer record register',
}
const columns:Column[]=[
  {key:'date',label:'Date and time'}, {key:'type',label:'Entry type'}, {key:'name',label:'Record'},
  {key:'details',label:'Details'}, {key:'entered',label:'Entered by'}, {key:'edited',label:'Last edited'},
]
const periods=['Today','Last 7 days','Choose a date','All'] as const
type Period=typeof periods[number]

function registerTypes(page:WorkflowPage){
  const types=(Object.keys(entryTypes) as WorkflowKind[]).filter(kind=>workflowPages[kind]===page).map(kind=>entryTypes[kind])
  return page==='Employers'?[...types,'Employer edited']:page==='Employment Readiness'?types:[...types,'Edited']
}
function partText(part:SummaryPart,tx:(text:string)=>string){
  if(typeof part==='string')return tx(part)
  return part.label.includes('{day}')?tx(part.label).replace('{day}',String(part.value)):tx(part.label)+' '+part.value
}
export function WorkflowRegisterTable({page,store,revision,open,canEdit,notify}:{store:Store;page:WorkflowPage;revision:number;open:(entry:RegisterEntry)=>void;canEdit:boolean;notify:(text:string)=>void}){
  const {tx,language}=useLanguage()
  const [period,setPeriod]=useState<Period>('Today')
  const today=indiaDate()
  const [date,setDate]=useState(today)
  const [type,setType]=useState('')
  const [result,setResult]=useState<{key:string;rows:RegisterEntry[];error?:boolean}>({key:'',rows:[]})
  const first=period==='All'?'':period==='Last 7 days'?day(today,-6):period==='Choose a date'?(date||today):today
  const last=period==='Choose a date'?(date||today):today
  const key=JSON.stringify([page,first,last,revision])
  useEffect(()=>{
    let active=true
    pageEntries(page,first,last).then(rows=>{if(active)setResult({key,rows})})
      .catch(()=>{if(active)setResult({key,rows:[],error:true})})
    return ()=>{active=false}
  },[key,page,first,last])
  const loading=result.key!==key
  const rows:RecordRow[]=loading?[]:result.rows.filter(entry=>!type||entry.type===type).map(entry=>{
    const action=()=>open(entry)
    const key=entry.record.kind==='enrollment'||entry.record.kind==='readiness'?entry.record.id
      :entry.record.kind==='placement'?store.placementAttempts.find(attempt=>attempt.id===entry.record.id)?.candidateKey
      :entry.record.kind==='followup'?entry.record.id.split('|')[0]:undefined
    const person=key?store.people.find(candidate=>candidate.key===key):undefined
    return {id:entry.id,status:entry.type,searchValues:person?candidateAliases(person):undefined,values:{
      date:indiaTime(entry.at,language),type:tx(entry.type),name:[tx(entry.name),person?candidateNumber(person):entry.publicId].filter(Boolean).join(' · '),
      details:entry.details.map(part=>partText(part,tx)).join(', '),entered:tx(entry.by),
      edited:entry.edited?tx(entry.edited.by)+' · '+indiaTime(entry.edited.at,language):tx('Not recorded'),
    },sortValues:{date:entry.at,edited:entry.edited?.at??''},open:action,edit:canEdit?action:undefined}
  })
  return <div className="mobilisation-register">
    <p className="drawer-explainer">{tx('Demo user')} · {tx(DEMO_USER)} · {tx('India time (IST)')}</p>
    {result.error&&!loading&&<p role="alert" className="inline-error">{tx('The register could not be opened.')}</p>}
    <Table title={titles[page]} columns={columns} rows={rows} plainFirst staticRows showEdit={canEdit} hideStatus namedExport notify={notify}
      emptyTitle={loading?'Loading register…':period==='Today'&&!rows.length?'No entries today':undefined}
      filters={<div className="register-filters">
        <label className="select-control"><select aria-label={tx('Register date filter')} value={period} onChange={event=>setPeriod(event.target.value as Period)}>
          {periods.map(option=><option key={option} value={option}>{tx(option)}</option>)}
        </select></label>
        {period==='Choose a date'&&<label className="select-control"><input type="date" aria-label={tx('Choose a date')} value={date} max={today} onChange={event=>setDate(event.target.value)}/></label>}
        <label className="select-control"><select aria-label={tx('Entry type')} value={type} onChange={event=>setType(event.target.value)}>
          <option value="">{tx('All')}</option>{registerTypes(page).map(option=><option key={option} value={option}>{tx(option)}</option>)}
        </select></label>
      </div>}/>
  </div>
}
