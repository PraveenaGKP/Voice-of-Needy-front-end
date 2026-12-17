import {AttendanceForm} from './attendance-form'
import {droppedOutAt,localToday} from './training'
import {Component, Suspense, lazy, useEffect, useMemo, useRef, useState} from 'react'
import type {ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Bar,BarChart,CartesianGrid,Legend,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {Activity, ArrowRight, Bell, BriefcaseBusiness, Building2, CalendarDays, ChevronDown, ChevronRight, CircleCheck, CircleHelp, ClipboardCheck, Clock3, Database, Download, Filter, FlaskConical, GraduationCap, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen, Plus, RotateCcw, ShieldCheck, Target, TrendingUp, UserCheck, UserRound, UsersRound, X} from 'lucide-react'
import '@fontsource-variable/dm-sans'
import {ASSESSMENT_ENABLED} from './features'
import {useSave} from './save'
import './style.css'
import vnfIcon from './vnf-icon.png'
import {AS_OF,CENTRES,DISABILITIES,DISTRICTS,DOMAINS,EDUCATION,GENDERS,MOBILISERS,MODULES,PROJECTS,SOURCES,fmtDate,month,day,seedLegacy} from './data'
import type {Milestone,Store} from './data'
import {FILTERS,FY,PAGES,STAGES,days,happened,mean,metrics,scoped} from './metrics'
import type {Filters,Page,Scope} from './metrics'
import {analytics,dataQuality,journeyStats,tasks} from './analytics'
import type {Selection} from './analytics'
import {ACTIONS,formFields,quickAction} from './actions'
import type {Action} from './actions'
import {ActionForm,BarPanel,Drawer,Empty,FormFooter,MetricCard,Panel,RetentionPanel,Table,TrendPanel,integer} from './components'
import {BatchDetail,EmployerDetail,ParticipantDetail,QualityIntro,batchRecords,employerRecords,followupRecords,personRecords,placementAttemptRecords} from './records'
import type {Detail} from './records'
import {LanguageProvider, savedMessage, translate, useLanguage} from './i18n'
import type {Language} from './i18n'
import {CandidateRecordForm,MobilisationTables} from './mobilisation-tables'
import type {CandidateEditor} from './mobilisation-tables'
import {applyRegister,readRegister,registrationAction,saveRegister} from './mobilisation-register'
import {indiaDate,readyForRegistration} from './mobilisation-rules'
import {candidateNumber,hasEnrollment,identityLedgerKey,identityLock,migrateCandidateLifecycle,mobilisationId} from './registration'
import type {RegisterState} from './mobilisation-register'
import type {RecordRow} from './components'
import {WorkflowRegisterTable} from './workflow-register-table'
import {EmployerEditForm} from './employer-workflow'
import {applyWorkflowPatches,backupCandidateLifecycle,loadSavedDetails,loadWorkflow,saveWorkflow,verifyWorkflowRevision,workflowPages} from './workflow-register'
import type {RecordRef,RegisterEntry,SavedDetails,WorkflowChange,WorkflowKind,WorkflowPage} from './workflow-register'
import {applyAttendanceWorkflow,applyWorkflowForm,attendanceFor,followupRef,openWorkflowForm,workflowAction} from './workflow-operations'

const icons=[LayoutDashboard,UsersRound,GraduationCap,ClipboardCheck,UserCheck,BriefcaseBusiness,Building2]
const metricIcons=[UsersRound,UserRound,Target,GraduationCap,ClipboardCheck,ShieldCheck,BriefcaseBusiness,TrendingUp]
const metricColours=['indigo','teal','amber','brick','indigo','teal','brick','amber']
const titles:Record<Page,string>={
  Overview:'Program overview',Mobilisation:'Mobilisation & registration',Training:'Training',Assessment:'Assessment','Employment Readiness':'Employment readiness','Placement & Retention':'Placement & follow-up',Employers:'Employers'
}
const descriptions:Record<Page,string>={
  Overview:'Track the candidate journey from first contact to sustained employment.',
  Mobilisation:'Assign telecalling lists, record candidate responses, verify documents and complete registration.',
  Training:'Monitor attendance, curriculum delivery and progress across active cohorts.',
  Assessment:'Track who was assessed and how candidate scores changed over time.',
  'Employment Readiness':'Resolve readiness gaps and match candidates to suitable vacancies.',
  'Placement & Retention':'Verify job starts, assess suitability and follow sustained employment.',
  Employers:'Track employer relationships, accessible vacancies and hiring outcomes.'
}
const ROLES=['Leadership','Mobiliser','Trainer & Placement coordinator'] as const
type Role = typeof ROLES[number]
const emphasis:Record<Role,string[]>={
  Leadership:['Outreach follow-ups','Missing assessments','Waiting for job matching','Unverified placements'],
  Mobiliser:['Outreach follow-ups'],
  'Trainer & Placement coordinator':['Repeated absence','Missing assessments','Waiting for job matching','Unverified placements','Overdue retention follow-ups']
}
const editRights:Record<Role,Page[]| 'all'>={
  Leadership:'all',
  Mobiliser:['Mobilisation'],
  'Trainer & Placement coordinator':['Training','Assessment','Employment Readiness','Placement & Retention','Employers']
}
const canRoleEdit=(role:Role,page:Page)=>editRights[role]==='all'||editRights[role].includes(page)
const pageNumber=(page:Page)=>PAGES.indexOf(page)+1
const pageLabel=(page:Page)=>page==='Mobilisation'?'Mobilisation & Registration':page
const numbered=(page:Page,index:number,label:string)=>`${pageNumber(page)}.${index} ${label}`
const slug=(page:Page)=>page.toLowerCase().replace(' & ',' ').replaceAll(' ','-')
const assessmentBlocked=(page:Page)=>page==='Assessment'&&!ASSESSMENT_ENABLED
const hashPage=()=>PAGES.find(p=>'#'+slug(p)===location.hash)??'Overview'
const pageFromHash=()=>assessmentBlocked(hashPage())?'Overview':hashPage()
const assessmentNotice='Assessments is not active now'
const isFullMonth=(f:Filters)=>Boolean(f.start&&f.end&&f.start.slice(0,7)===f.end.slice(0,7)&&f.start.endsWith('-01')&&f.end===monthEnd(f.start.slice(0,7)))
const niceMonth=(s:string)=>new Intl.DateTimeFormat('en-IN',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(s.slice(0,7)+'-01T00:00:00Z'))
const dateLabel=(f:Filters)=>f.start&&f.end?(isFullMonth(f)?niceMonth(f.start):fmtDate(f.start)+' – '+fmtDate(f.end)):f.start?'From '+fmtDate(f.start):f.end?'Until '+fmtDate(f.end):'All reporting periods'
const monthEnd=(m:string)=>day(month(m+'-01',1),-1)
const monthOptions=Array.from({length:32},(_,i)=>month(AS_OF,-i).slice(0,7))
const filterLabels:Partial<Record<keyof Filters,string>>={fy:'Financial year',centre:'Centre',batch:'Batch',project:'Project',mobiliser:'Mobiliser',district:'District',gender:'Gender',disability:'Disability type',source:'Mobilisation source',status:'Candidate status',education:'Education',assessmentType:'Assessment Type'}
const filterOptions:Partial<Record<keyof Filters,string[]>>={fy:FY,centre:CENTRES,project:PROJECTS,mobiliser:MOBILISERS,district:DISTRICTS,gender:GENDERS,disability:DISABILITIES,source:SOURCES,status:[...STAGES,'Dropped out'],education:EDUCATION,assessmentType:['Baseline','Endline']}
function Logo(){return <div className="brand"><span className="brandmark"><img src={vnfIcon} alt="Voice of Needy wheelchair icon"/></span><div><strong>Voice of Needy</strong><span>FOUNDATION</span></div></div>}
function Sidebar({page,go,open,close,about,tx,collapsed,toggle}:{page:Page;go:(p:Page)=>void;open:boolean;close:()=>void;about:()=>void;tx:(s:string)=>string;collapsed:boolean;toggle:()=>void}){
  const side=useRef<HTMLElement>(null)
  useEffect(()=>{
    if(open)side.current?.querySelector<HTMLAnchorElement>('a[aria-current]')?.focus()
  },[open])
  return <><button className={'mobile-scrim '+(open?'visible':'')} aria-label="Close menu" onClick={close}/><aside id="workspace-navigation" ref={side} className={'sidebar '+(open?'open ':'')+(collapsed?'collapsed':'')} onKeyDown={e=>{if(open&&e.key==='Escape'){e.preventDefault();close();document.querySelector<HTMLButtonElement>('.hamburger')?.focus()}}}>
    <Logo/><div className="side-id"><span className="app-dot"/><div><strong>Livelihood IDS</strong><small>Integrated Data System</small></div></div>
    <div className="nav-caption">{tx('WORKSPACE')}</div>
    <nav aria-label="Program sections">{PAGES.map((p,i)=>{
      const Icon=icons[i], label=`${i+1}. ${tx(pageLabel(p))}`
      const content=<><Icon size={18}/><span>{label}</span>{p===page&&<i/>}</>
      return assessmentBlocked(p)
        ? <button key={p} type="button" className="nav-unavailable" aria-disabled="true" aria-label={label} title={collapsed?label:undefined} onClick={()=>go(p)}>{content}</button>
        : <a key={p} href={'#'+slug(p)} aria-label={label} title={collapsed?label:undefined} aria-current={p===page?'page':undefined} onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();go(p)}}}>{content}</a>
    })}</nav>
    <div className="sidebar-foot"><button onClick={about}><CircleHelp size={17}/> <span>{tx('About this workspace')}</span></button><button className="sidebar-collapse" aria-label={tx(collapsed?'Expand navigation':'Collapse navigation')} title={tx(collapsed?'Expand navigation':'Collapse navigation')} onClick={toggle}>{collapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}<span>{tx(collapsed?'Expand navigation':'Collapse navigation')}</span></button></div>
  </aside></>
}
function FiltersBar({filters,set,store,pick,clear,tx,page}:{filters:Filters;set:(f:Filters)=>void;store:Store;pick?:Selection;clear:()=>void;tx:(s:string)=>string;page:Page}){
  const visible:(keyof Filters)[]=page==='Assessment'?['fy','centre','batch','project','assessmentType']:page==='Mobilisation'?['fy','centre','batch','project','mobiliser']:['fy','centre','batch','project']
  const selector=(key:keyof Filters)=>{
    const options=key==='batch'?store.batches.filter(b=>!filters.centre||b.centre===filters.centre).map(b=>b.id).reverse():filterOptions[key]??[]
    const label=filterLabels[key]??''
    const all=key==='fy'?'All financial years':key==='project'?'All projects':key==='mobiliser'?'All mobilisers':key==='assessmentType'?'All assessment types':'All '+(key==='batch'?'batches':key==='centre'?'centres':key==='status'?'statuses':'options')
    return <label key={key} className="select-control filter-select"><span className="sr-only">{tx(label)}</span><div><select aria-label={label} value={filters[key]} onChange={e=>{const value=e.target.value;set({...filters,[key]:value,...(key==='centre'&&filters.batch&&value&&!store.batches.some(b=>b.id===filters.batch&&b.centre===value)?{batch:''}:{})})}}><option value="">{tx(all)}</option>{options.map(o=><option value={o} key={o}>{key==='fy'?'FY '+o:o}</option>)}</select><ChevronDown size={14}/></div></label>
  }
  const keys=visible.filter(k=>Boolean(filters[k]))
  return <div className="filter-container">
    <div className="filter-inner"><span className="filter-prefix"><Filter size={16}/> {tx('Filters')}</span>
      {visible.map(selector)}
    </div>
    {keys.length>0&&<div className="chips"><span>{tx('Active filters')}</span>{keys.map(k=><button key={k} onClick={()=>set({...filters,[k]:''})}>{k==='fy'?'FY '+filters[k]:filters[k]} <X size={13}/></button>)}<button className="clear-link" onClick={clear}>{tx('Clear all')}</button></div>}
  </div>
}
function Hero({page,tx,children}:{page:Page;children?:ReactNode;tx:(s:string)=>string}){
  return <div className={'page-intro '+(page==='Overview'?'overview-intro':'')}><div><h1>{pageNumber(page)}. {tx(titles[page])}</h1></div>{children}</div>
}
const stageColours=['#006a9d','#0086c4','#009fe3','#56c9f2','#f79ac6','#f75ca8','#d83f8a','#a92d6b']
function JourneyPanel({scope,select,title,page}:{scope:Scope;select:(s:Selection)=>void;title:string;page:string}){
  const {tx}=useLanguage()
  const values:(number|null)[]=journeyStats(scope).map((value,i)=>!ASSESSMENT_ENABLED&&STAGES[i]==='Assessed'?null:value)
  const max=values[0]||1
  return <Panel title={title} description="Unique candidates reaching each milestone" className="journey-panel" extra={<span className="panel-chip"><Activity size={13}/> {tx('Cohort view')}</span>}>
    {values[0]?<><div className="journey-header">{['Stage','Candidates','Conversion','Dropout'].map(label=><span key={label}>{tx(label)}</span>)}</div><div className="journey-content">{STAGES.map((label,i)=>{
      const value=values[i], previous=values[i-1]
      const conversion=value===null||previous===null?null:i&&previous?Math.round(100*value/previous):100
      return <div className="journey-row" key={label}>
        <span><i style={{background:stageColours[i]}}/>{tx(label)}</span>
        {value===null?<span className="journey-unavailable">{tx('Data not available')}</span>:<>
          <span className="journey-bar"><i style={{background:stageColours[i],width:100*value/max+'%'}}/></span>
          <span className="journey-count">{integer(value)}</span><strong>{conversion===null?'—':conversion+'%'}</strong><small>{i&&conversion!==null?100-conversion+'%':'—'}</small>
        </>}
      </div>
    })}</div><p className="journey-note"><CircleHelp size={14}/> {tx('Conversion compares consecutive stages; dropout is 100% minus conversion.')}</p></>:<><Empty/>{!ASSESSMENT_ENABLED&&<p className="journey-unavailable">{tx('Assessed')} · {tx('Data not available')}</p>}</>}
  </Panel>
}
function FunnelPanel({title,spec}:{title:string;spec:{rows:{label:string;value:number|null}[]}}){
  const values=spec.rows.map(row=>row.value??0),max=values[0]||1
  return <Panel title={title} className="journey-panel"><div className="journey-header"><span>Stage</span><span>Candidates</span><span>Conversion</span><span>Dropout</span></div><div className="journey-content">{spec.rows.map((row,i)=>{const conversion=i&&values[i-1]?Math.round(100*values[i]/values[i-1]):100;return <div className="journey-row" key={row.label}><span><i style={{background:stageColours[i%stageColours.length]}}/>{row.label}</span><span className="journey-bar"><i style={{background:stageColours[i%stageColours.length],width:100*values[i]/max+'%'}}/></span><span className="journey-count">{integer(values[i])}</span><strong>{conversion}%</strong><small>{i?100-conversion+'%':'—'}</small></div>})}</div></Panel>
}
function Attention({scope,role,open,all,title='Needs attention'}:{scope:Scope;role:Role;open:(name:string)=>void;all:()=>void;title?:string}){
  const list=tasks(scope)
  const highlights=[...list].sort((a,b)=>{
    const order=(name:string)=>emphasis[role].includes(name)?emphasis[role].indexOf(name):10
    return order(a.label)-order(b.label)
  })
  const taskIcons=[Clock3,UsersRound,Activity,ClipboardCheck,BriefcaseBusiness,ShieldCheck,CalendarDays,Database]
  return <Panel title={title} description="Priority follow-ups and delivery gaps" className="attention-panel" extra={<span className="attention-mark"><Bell size={16}/></span>}>
    <div className="attention-list">{highlights.map(t=>{const Icon=taskIcons[list.indexOf(t)];return <button key={t.name} onClick={()=>open(t.name)} title={t.name}><span className={'alert-icon '+t.tone}><Icon size={16}/></span><span>{t.label}</span><strong>{integer(t.records?.length??t.batchRecords?.length??0)}</strong><ChevronRight size={15}/></button>})}</div>
    <button className="text-button" onClick={all}>View action queue <ArrowRight size={15}/></button>
  </Panel>
}
function Quality({scope,open,title='Data quality'}:{scope:Scope;open:(name:string)=>void;title?:string}){
  return <Panel title={title} description="Records that need review or verification" className="quality-panel" extra={<span className="panel-chip"><Database size={14}/> Checks</span>}>
    <div className="quality-list">{dataQuality(scope).map(([label,rows])=><button key={label} onClick={()=>open(label)}><span><i className="quality-dot amber"/>{label}</span><strong>{integer(rows.length)}</strong><ChevronRight size={15}/></button>)}</div>
  </Panel>
}
function MobiliserTargets({title,scope,canEdit,start,tx}:{title:string;scope:Scope;canEdit:boolean;start:(a:Action)=>void;tx:(s:string)=>string}){
  const startYear=Number(scope.start?.slice(0,4)||'2026')
  const rows=Array.from({length:12},(_,index)=>{const date=new Date(Date.UTC(startYear,3+index,1)).toISOString().slice(0,7);const people=scope.people.filter(p=>p.contacted.startsWith(date));return {date,target:people.length,responded:people.filter(p=>Boolean(p.contactOutcome)||p.response!=='Pending').length,ready:people.filter(p=>Boolean(p.registered)||(p.response==='Interested'&&p.eligibility==='Eligible'&&Boolean(p.checks['Documents verified']))).length,registered:people.filter(p=>Boolean(p.registered)).length}})
  return <Panel title={title} description="Financial-year target-list progress" className="mobiliser-targets">
    <div className="mobiliser-target-head monthly"><span>{tx('Month')}</span><span>{tx('Target')}</span><span>{tx('Responses')}</span><span>{tx('Ready')}</span><span>{tx('Registered')}</span><span>{tx('Progress')}</span></div>
    {rows.map(row=><div className="mobiliser-target-row monthly" key={row.date}><strong>{niceMonth(row.date+'-01')}</strong><span>{integer(row.target)}</span><span>{integer(row.responded)}</span><span>{integer(row.ready)}</span><span>{integer(row.registered)}</span><span className="target-progress"><i style={{width:(row.target?100*row.responded/row.target:0)+'%'}}/><small>{row.target?Math.round(100*row.responded/row.target):0}%</small></span></div>)}
  </Panel>
}
function ProfileInstrument({scope,start,canEdit}:{scope:Scope;start:(action:Action,defaults?:Record<string,string>)=>void;canEdit:boolean}){
  const action=ACTIONS['Employment Readiness'].find(a=>a.title==='Create / update candidate profile')
  const complete=scope.people.filter(p=>happened(p.checks['Individual profile']??'',scope.at)).length
  return <Panel title="Candidate profile" description="Created inside IDS by the trainer · final 62-question instrument pending" className="profile-instrument">
    <div><strong>{complete}</strong><span>profiles completed in the current scope</span></div><p>The preview captures core personal, livelihood, trainer-observation and support sections. The final 62 questions can be inserted when approved.</p>{canEdit&&action&&<button className="button primary" onClick={()=>start(action)}>Create / update profile</button>}
  </Panel>
}
function TrainingSummary({scope,action}:{scope:Scope;action?:ReactNode}){
  const active=scope.batches.filter(batch=>batch.start<=scope.at&&batch.end>=scope.at)
  return <Panel title={numbered('Training',5,'Session completion by active batch')} className="training-summary" extra={action}><div className="scroll-table"><table><thead><tr><th>Batch</th><th>Overall</th>{MODULES.map(module=><th key={module}>{module}</th>)}</tr></thead><tbody>{active.map(batch=>{const completed=batch.sessions.filter(session=>session.status==='Completed'&&session.date<=scope.at);return <tr key={batch.id}><td><strong>{batch.id}</strong></td><td>{batch.sessions.length?Math.round(100*completed.length/batch.sessions.length):0}%</td>{MODULES.map(module=>{const planned=batch.sessions.filter(session=>session.module===module);const done=planned.filter(session=>session.status==='Completed'&&session.date<=scope.at);return <td key={module}>{planned.length?Math.round(100*done.length/planned.length):0}%</td>})}</tr>})}</tbody></table></div></Panel>
}
function AttendanceByDay({scope,action}:{scope:Scope;action?:ReactNode}){
  const {tx}=useLanguage()
  const active=scope.batches.filter(batch=>batch.start<=scope.at&&batch.end>=scope.at)
  const visible=active.length?active:scope.batches
  const cohorts=['Overall',...visible.map(batch=>batch.id)]
  const logs=scope.people.filter(person=>visible.some(batch=>batch.id===person.batch)).flatMap(person=>
    person.attendance.filter(mark=>mark.date<=scope.at).map(mark=>({batch:person.batch,day:mark.day??days(person.enrolled,mark.date)+1,present:mark.present?100:0})))
  const rate=(key:string,first:number,last:number)=>mean(logs.filter(mark=>(key==='Overall'||mark.batch===key)&&mark.day>=first&&mark.day<=last).map(mark=>mark.present))
  const daily=Array.from({length:45},(_,index)=>({day:index+1,rates:Object.fromEntries(cohorts.map(key=>[key,rate(key,index+1,index+1)]))}))
  const data=Array.from({length:9},(_,index)=>({week:tx('Week {week}').replace('{week}',String(index+1)),...Object.fromEntries(cohorts.map(key=>[key,rate(key,index*5+1,index*5+5)]))}))
  const showRate=(value:number|null)=>value===null?'—':Math.round(value)+'%'
  const colours=['#009fe3','#f75ca8','#006a9d','#a92d6b','#56c9f2']
  return <Panel title={numbered('Training',6,'Weekly attendance by batch')} className="attendance-days" extra={action}><div className="chart-frame wide-chart"><ResponsiveContainer width="100%" height={300} minWidth={720}><BarChart data={data} margin={{top:10,right:18,left:-6,bottom:10}}><CartesianGrid vertical={false} stroke="#dff4fc"/><XAxis dataKey="week" tick={{fontSize:14,fill:'#3c6174'}}/><YAxis domain={[0,100]} tickFormatter={value=>value+'%'} tick={{fontSize:14,fill:'#3c6174'}}/><Tooltip formatter={value=>Math.round(Number(value))+'%'}/><Legend/>{cohorts.map((key,index)=><Bar key={key} dataKey={key} fill={colours[index%colours.length]} radius={[4,4,0,0]} maxBarSize={22} isAnimationActive={false}/>)}</BarChart></ResponsiveContainer></div><details className="attendance-details"><summary>View daily attendance table</summary><div className="scroll-table"><table><thead><tr><th>Training day</th><th>Overall</th>{visible.map(b=><th key={b.id}>{b.id}</th>)}</tr></thead><tbody>{daily.map(row=><tr key={row.day}><td>{tx('Day {day}').replace('{day}',String(row.day))}</td><td>{showRate(row.rates.Overall)}</td>{visible.map(b=><td key={b.id}>{showRate(row.rates[b.id])}</td>)}</tr>)}</tbody></table></div></details></Panel>
}
function TrainingOperations({scope}:{scope:Scope}){
  const [page,setPage]=useState(0)
  const dropout=scope.people.filter(p=>droppedOutAt(p,scope.at))
  const reasons=[...new Set(dropout.map(p=>p.dropoutReason))].map(reason=>({reason:reason||'Missing data',count:dropout.filter(p=>p.dropoutReason===reason).length})).sort((a,b)=>b.count-a.count).slice(0,3)
  const pageSize=5,total=Math.max(1,Math.ceil(scope.batches.length/pageSize)),safe=Math.min(page,total-1),shown=scope.batches.slice(safe*pageSize,(safe+1)*pageSize)
  return <Panel title={numbered('Training',7,'Dropouts and training updates')} className="training-operations"><div className="training-ops-grid"><div><h3>Dropouts by batch</h3>{shown.map(b=>{const count=dropout.filter(p=>p.batch===b.id).length;return <div className="ops-row" key={b.id}><span>{b.id}</span><strong>{count}</strong></div>})}<div className="ops-pagination"><span>{scope.batches.length?`${safe*pageSize+1}–${Math.min((safe+1)*pageSize,scope.batches.length)} of ${scope.batches.length}`:'0'} batches</span><div><button className="button secondary" disabled={safe===0} onClick={()=>setPage(safe-1)}>Previous</button><span>{safe+1} / {total}</span><button className="button secondary" disabled={safe+1>=total} onClick={()=>setPage(safe+1)}>Next</button></div></div></div><div><h3>Top dropout reasons</h3>{reasons.map(r=><div className="ops-row" key={r.reason}><span>{r.reason}</span><strong>{r.count}</strong></div>)}</div></div></Panel>
}
function AssessmentBatchEntry({scope,store,saveStore}:{scope:Scope;store:Store;saveStore:(s:Store,item:string)=>void}){
  const {tx}=useLanguage()
  const {saving,error,run}=useSave()
  const [batch,setBatch]=useState(scope.batches[0]?.id??'')
  const [phase,setPhase]=useState<'Baseline'|'Endline'>('Baseline')
  const [module,setModule]=useState<(typeof MODULES)[number]>('Retail')
  const people=scope.people.filter(p=>p.batch===batch&&hasEnrollment(p)&&happened(p.enrolled,scope.at))
  const [scores,setScores]=useState<Record<string,string>>({})
  const save=()=>run(()=>{
    const entered=people.filter(p=>scores[p.key]?.trim())
    if(!entered.length)throw new Error('Enter at least one assessment score.')
    if(entered.some(p=>!Number.isFinite(Number(scores[p.key]))||Number(scores[p.key])<0||Number(scores[p.key])>100))throw new Error('Enter scores between 0 and 100.')
    const keys=new Set(entered.map(p=>p.key))
    const updated={...store,people:store.people.map(p=>{if(!keys.has(p.key))return p;const score=Number(scores[p.key]);const prior=p.assessments.find(a=>a.phase===phase);const result={id:prior?.id??'A-'+crypto.randomUUID().slice(0,8),phase,date:AS_OF,scores:{...(prior?.scores??{}),[module]:score}};return {...p,assessments:[...p.assessments.filter(a=>a.phase!==phase),result]}})}
    saveStore(updated,'Module scores')
    setScores({})
  })
  return <Panel title="Batch assessment entry" className="assessment-batch"><form className="action-form" onSubmit={event=>{event.preventDefault();void save()}}><div className="batch-entry-controls"><label>Batch<select value={batch} onChange={e=>setBatch(e.target.value)}>{scope.batches.map(b=><option key={b.id}>{b.id}</option>)}</select></label><label>Module<select value={module} onChange={e=>setModule(e.target.value as typeof module)}>{MODULES.map(m=><option key={m}>{m}</option>)}</select></label><label>Assessment type<select value={phase} onChange={e=>setPhase(e.target.value as typeof phase)}><option>Baseline</option><option>Endline</option></select></label></div><div className="assessment-score-list">{people.slice(0,30).map(p=><label key={p.key}><span><strong>{p.name}</strong><small>{candidateNumber(p)}</small></span><input type="number" min="0" max="100" placeholder="Score" value={scores[p.key]??''} onChange={e=>setScores(v=>({...v,[p.key]:e.target.value}))}/></label>)}</div><p className="pending-note">The final module questionnaires are pending. This workflow stores baseline and endline scores separately for every module.</p>{error&&<p role="alert" className="inline-error">{tx(error)}</p>}<FormFooter close={()=>setScores({})} saving={saving} label="Save module scores"/></form></Panel>
}
function InlineMobilisationForms({store,scope,saveStore}:{store:Store;scope:Scope;saveStore:(s:Store,item:string)=>void}){
  const [mode,setMode]=useState<'verify'|'follow'|null>(null)
  const action=mode==='verify'?ACTIONS.Mobilisation.find(a=>a.title==='Verify documents'):ACTIONS.Mobilisation.find(a=>a.title==='Schedule follow-up')
  return <Panel title={numbered('Mobilisation',11,'Candidate updates')} className="inline-actions"><div className="inline-action-tabs"><button className="button secondary" aria-pressed={mode==='verify'} onClick={()=>setMode('verify')}>Document verification</button><button className="button secondary" aria-pressed={mode==='follow'} onClick={()=>setMode('follow')}>Follow-up</button></div>{mode&&action?<ActionForm action={action} store={store} scope={scope} close={()=>setMode(null)} save={next=>{saveStore(next,action.title);setMode(null)}}/>:<p>Select an update type to work in-page.</p>}</Panel>
}
function ReadinessByBatch({scope}:{scope:Scope}){
  return <Panel title={numbered('Employment Readiness',7,'Readiness by batch')}><div className="scroll-table"><table><thead><tr><th>Batch</th><th>Centre</th><th>Facilitator / Person in Charge</th><th>Due candidates</th><th>Placement-ready</th></tr></thead><tbody>{scope.batches.map(batch=>{const people=scope.people.filter(p=>p.batch===batch.id&&happened(p.trained,scope.at));const ready=people.filter(p=>happened(p.ready,scope.at));return <tr key={batch.id}><td><strong>{batch.id}</strong></td><td>{batch.centre}</td><td>{people[0]?.mobiliser||'To be assigned'}</td><td>{people.length}</td><td>{ready.length} ({people.length?Math.round(100*ready.length/people.length):0}%)</td></tr>})}</tbody></table></div></Panel>
}
function MoreInsights({title='More insights',children}:{title?:string;detail:string;children:ReactNode}){
  const {tx}=useLanguage()
  return <details className="more-insights"><summary><span><strong>{tx(title)}</strong></span><span>{tx('View')} <ChevronDown size={16}/></span></summary><div className="more-insights-content">{children}</div></details>
}
type Overlay={kind:'workflow';workflow:WorkflowKind;ref?:RecordRef;saved?:SavedDetails;source?:RegisterEntry}|{kind:'candidate-record';editor:CandidateEditor}|{kind:'attendance';batch?:string}|{kind:'detail';detail:Detail}|{kind:'form';action:Action;defaults?:Record<string,string>}|{kind:'metric';index:number}|{kind:'task';name:string}|{kind:'quality';name:string}|{kind:'queue'|'about'|'report'}
const actionDescription:Partial<Record<Page,string>>={Mobilisation:'Candidate mobilisation and registration records',Training:'Batches',Assessment:'Candidate assessments','Employment Readiness':'Candidate readiness','Placement & Retention':'Placement and follow-up records',Employers:'Employer pipeline'}
function Dashboard(){
  const [initialRegister]=useState(()=>{
    try{return {records:readRegister(),error:false}}
    catch{return {records:{} as RegisterState,error:true}}
  })
  const [register,setRegister]=useState(initialRegister.records)
  const [store,setStore]=useState(()=>applyRegister(seedLegacy(),initialRegister.records))
  const [workflowRevision,setWorkflowRevision]=useState<number|null>(null)
  const workflowOpen=useRef(0)
  useEffect(()=>{
    let active=true
    const load=async()=>{
      const latestRegister=readRegister()
      const {patches,revision}=await loadWorkflow()
      if(!localStorage.getItem(identityLedgerKey))await backupCandidateLifecycle(latestRegister,patches)
      const ledger=JSON.parse(localStorage.getItem(identityLedgerKey)??'{}')
      const migrated=migrateCandidateLifecycle(applyWorkflowPatches(applyRegister(store,latestRegister),patches),ledger)
      localStorage.setItem(identityLedgerKey,JSON.stringify(migrated.ledger))
      if(active){setStore(migrated.store);setRegister(latestRegister);setWorkflowRevision(revision)}
    }
    const opening=navigator.locks?navigator.locks.request(identityLock,load):load()
    opening.catch(()=>{if(active)setWorkflowRevision(-1)})
    return ()=>{active=false}
  },[])
  const [page,setPage]=useState<Page>(pageFromHash)
  const [role,setRole]=useState<Role>('Leadership')
  const [language,setLanguage]=useState<Language>('en')
  const [filters,setFilters]=useState<Filters>(()=>({...FILTERS,fy:'2026–27'}))
  const [mobile,setMobile]=useState(false)
  const [navCollapsed,setNavCollapsed]=useState(()=>localStorage.getItem('vnf-ids-nav-collapsed')==='true')
  const [overlay,setOverlay]=useState<Overlay[]>([])
  const [notices,setNotices]=useState<{id:number;text:string;saved:boolean}[]>([])
  const noticeId=useRef(0)
  const noticeTimers=useRef(new Map<number,ReturnType<typeof setTimeout>>())
  const [tab,setTab]=useState<'analytics'|'records'>('analytics')
  const [readinessFilter,setReadinessFilter]=useState('')
  const tx=(value:string)=>translate(value,language)
  useEffect(()=>{document.documentElement.lang=language},[language])
  const canEditPage=(target:Page)=>!assessmentBlocked(target)&&canRoleEdit(role,target)
  const canEdit=canEditPage(page)
  useEffect(()=>{workflowOpen.current++},[page,role])
  const currentOverlay=overlay.at(-1)
  const push=(x:Overlay)=>setOverlay(a=>[...a,x])
  const close=()=>setOverlay(a=>a.slice(0,-1))
  const dismiss=(id:number)=>{
    clearTimeout(noticeTimers.current.get(id))
    noticeTimers.current.delete(id)
    setNotices(current=>current.filter(notice=>notice.id!==id))
  }
  const notify=(text:string,saved=false)=>{
    const id=++noticeId.current
    setNotices(current=>[...current,{id,text,saved}])
    noticeTimers.current.set(id,setTimeout(()=>dismiss(id),5500))
  }
  const saveStore=(next:Store,item:string)=>{setStore(next);notify(item,true)}
  const notificationRegion=<div className="toast-stack" role="status" aria-live="polite" aria-atomic="false">{notices.map(({id,text,saved})=>
    <div className="toast" key={id}><CircleCheck size={19} aria-hidden="true"/><span>{saved?savedMessage(text,language):tx(text)}</span><button className="icon-button" onClick={()=>dismiss(id)} aria-label={tx('Dismiss notification')}><X size={16}/></button></div>
  )}</div>
  const openDetail=(detail:Detail)=>push({kind:'detail',detail})
  const start=(action:Action,defaults?:Record<string,string>)=>{
    const allowed=action===quickAction?canEdit:PAGES.some(p=>canEditPage(p)&&ACTIONS[p].includes(action))
    if(!allowed){notify(tx('You have view access on this page.'));return}
    if(action===workflowAction('enrollment')){void startWorkflow('enrollment');return}
    if(page==='Mobilisation'&&defaults?.record&&['Record contact response','Add candidate note','Verify documents','Schedule outreach follow-up','Mark possible duplicate'].includes(action.title)){
      push({kind:'candidate-record',editor:{kind:'edit-mobilisation',id:defaults.record}})
      return
    }
    if(page==='Mobilisation'&&(action.title==='Upload target list'||action.title==='Add candidate')){
      push({kind:'candidate-record',editor:{kind:action.title==='Add candidate'?'add':'import'}})
      return
    }
    if(action===registrationAction){
      const candidate=store.people.find(person=>person.key===defaults?.record)
      push({kind:'candidate-record',editor:candidate?.registered?{kind:'edit-registration',id:candidate.key}:{kind:'register',eligible:mobilisationScope.people.filter(readyForRegistration).map(person=>person.key)}})
      return
    }
    push({kind:'form',action,defaults})
  }
  const go=(p:Page)=>{if(assessmentBlocked(p)){setMobile(false);notify(assessmentNotice);return}setPage(p);if(p!=='Mobilisation')setFilters(f=>({...f,mobiliser:''}));setTab('analytics');setOverlay([]);setMobile(false);setReadinessFilter('');if(location.hash!=='#'+slug(p))history.pushState(null,'','#'+slug(p));window.scrollTo(0,0)}
  useEffect(()=>{
    const redirectAssessment=()=>{
      if(!assessmentBlocked(hashPage()))return
      history.replaceState(null,'','#overview')
      notify(assessmentNotice)
    }
    const update=()=>{redirectAssessment();setPage(pageFromHash());setOverlay([]);setTab('analytics');window.scrollTo(0,0)}
    redirectAssessment()
    window.addEventListener('popstate',update)
    window.addEventListener('hashchange',update)
    return()=>{window.removeEventListener('popstate',update);window.removeEventListener('hashchange',update)}
  },[])
  useEffect(()=>{
    const timers=noticeTimers.current
    return()=>timers.forEach(timer=>clearTimeout(timer))
  },[])
  useEffect(()=>{localStorage.setItem('vnf-ids-nav-collapsed',String(navCollapsed))},[navCollapsed])
  const base=useMemo(()=>{
    const today=localToday()
    const at=page==='Training'||page==='Employment Readiness'
      ? store.batches.reduce((latest,batch)=>{
        const lastDay=(batch.attendanceSheets??[]).reduce((date,sheet)=>sheet.day!==null&&sheet.date>date?sheet.date:date,latest)
        return page==='Training'?batch.sessions.reduce((date,session)=>session.status==='Completed'&&session.date<=today&&session.date>date?session.date:date,lastDay):lastDay
      },AS_OF)
      : AS_OF
    return scoped(store,filters,at)
  },[store,filters,page])
  const scope=base
  const mobilisationScope=useMemo(()=>page==='Mobilisation'?scoped(store,filters,indiaDate()):base,[page,store,filters,base])
  const cards=metrics(page,scope).slice(0,4).map((card,index)=>
    page==='Overview'&&index===3&&!ASSESSMENT_ENABLED
      ? {name:card.name,value:null,detail:'Data not available',unavailable:true}
      : card
  )
  const numberedCards=cards.map((m,i)=>({...m,name:numbered(page,i+1,m.name)}))
  const charts=useMemo(()=>analytics(page,scope,(filters.assessmentType||'Endline') as 'Baseline'|'Endline'),[page,scope,filters.assessmentType])
  const chartStart=5
  const numberedCharts=charts.map((spec,i)=>({...spec,title:numbered(page,chartStart+i,spec.title)}))
  const baseTasks=tasks(scope)
  const actions=ACTIONS[page]
  const updateFilters=(next:Filters)=>setFilters(next)
  const chartSelect=(_next:Selection)=>{}
  const readinessPeople=scope.people.filter(p=>hasEnrollment(p)&&happened(p.trained,scope.at)).filter(p=>readinessFilter==='profile'?!happened(p.checks['Individual profile']??'',scope.at):readinessFilter==='documents'?!happened(p.checks['Documents verified']??'',scope.at):readinessFilter==='resume'?!happened(p.checks['Current resume']??'',scope.at):readinessFilter==='ready'?!happened(p.ready,scope.at):true)
  const startWorkflow=async (workflow:WorkflowKind,ref?:RecordRef,source?:RegisterEntry)=>{
    if(!canEditPage(workflowPages[workflow]))return
    const request=++workflowOpen.current
    try{
      if(workflowRevision===null||workflowRevision<0)throw Error('The register could not be opened.')
      const saved=ref&&workflow!=='attendance'&&workflow!=='employer'?await loadSavedDetails(ref):undefined
      if(request===workflowOpen.current)push({kind:'workflow',workflow,ref,saved,source})
    }catch(error){if(request===workflowOpen.current)notify(error instanceof Error?error.message:'The register could not be opened.')}
  }
  const editRows=<T extends {rows:RecordRow[]}>(table:T,workflow:WorkflowKind,recordId:(row:RecordRow)=>string=row=>row.id):T=>({
    ...table,rows:table.rows.map(row=>({...row,edit:canEdit?()=>{
      const ref=workflow==='followup'?followupRef(store,row.id):{kind:workflow,id:recordId(row)}
      void startWorkflow(workflow,ref)
    }:undefined})),
  })
  const employerColumns=['id','name','location','status','roles','vacancies','engagement','next']
  const employersForPage=()=>{
    const table=employerRecords(scope.employers,scope,openDetail)
    return editRows({...table,columns:employerColumns.map(key=>{
      const column=table.columns.find(item=>item.key===key)!
      return key==='status'?{...column,label:'Status'}:column
    })},'employer')
  }
  const registerFor=(target:WorkflowPage)=><WorkflowRegisterTable key={target} store={store} page={target} revision={workflowRevision??0} canEdit={canEdit} notify={notify}
    open={entry=>void startWorkflow(entry.record.kind,entry.record,entry)}/>
  const saveWorkflowForm=async (update:(current:Store)=>WorkflowChange,message:string,source?:RegisterEntry,savedTitle=false)=>{
    if(workflowRevision===null||workflowRevision<0)throw Error('The register could not be opened.')
    const next=await saveWorkflow(store,workflowRevision,update,source,register)
    setStore(next.store)
    setWorkflowRevision(next.revision)
    close()
    requestAnimationFrame(()=>notify(next.enrollmentId
      ?tx('Enrollment saved. Candidate ID {id}').replace('{id}',next.enrollmentId)
      :message,next.enrollmentId?false:savedTitle))
  }
  const showWorkspace=()=>setTab('records')
  const showTask=(name:string)=>push({kind:'task',name})
  const participantTable=(name:string,people:Scope['people'],display:Page='Overview',milestone?:Milestone)=><Table title={name} {...personRecords(people,scope,store,openDetail,display,milestone)} compact notify={notify}/>
  const drawer=()=>{
    if(!currentOverlay)return null
    const item=currentOverlay
    let title='', subtitle='FICTIONAL DEMONSTRATION DATA', body:ReactNode=null
    if(item.kind==='workflow'){
      const {workflow,ref,saved,source}=item
      if(workflow==='attendance'){
        title='Take attendance'
        const editing=ref?attendanceFor(store,ref):undefined
        body=<AttendanceForm store={store} batches={editing?[editing.batch]:scope.batches} initialBatch={editing?.batch.id} initialSheet={editing?.sheet} close={close}
          commit={(batch,sheet,message)=>saveWorkflowForm(current=>applyAttendanceWorkflow(current,batch,sheet,ref),message,source)}/>
      }else if(workflow==='employer'&&ref){
        const employer=store.employers.find(item=>item.id===ref.id)
        title='Edit employer'
        if(employer)body=<EmployerEditForm employer={employer} store={store} scope={scope} close={close}
          save={update=>saveWorkflowForm(update,'Employer updated successfully',source)}/>
      }else{
        const editor=openWorkflowForm(store,scope,workflow,ref,saved)
        title=editor.action.title
        body=<ActionForm action={editor.action} store={store} scope={scope} defaults={editor.values} resetOnRecordChange={workflow==='readiness'&&!ref} close={close} commit={values=>{
          const fields=formFields(editor.action,store,scope,values)
          const readinessUpdate=workflow==='readiness'&&!ref
          const initial=readinessUpdate
            ?Object.fromEntries(formFields(editor.action,store,scope,{batch:values.batch,record:values.record}).map(field=>[field.key,field.value??'']))
            :editor.initial
          const changed=ref||readinessUpdate?fields
            .filter(field=>!field.readOnly&&(!readinessUpdate||!['batch','record'].includes(field.key))&&values[field.key]!==initial[field.key])
            .map(field=>field.label):[]
          return saveWorkflowForm(current=>applyWorkflowForm(current,workflow,values,ref,saved,changed),ref?'Record updated successfully':editor.action.title,source,!ref)
        }}/>
      }
    }else if(item.kind==='candidate-record'){
      const {editor}=item
      title=editor.kind==='add'?'Add candidate':editor.kind==='import'?'Import mobilisation list':editor.kind==='register'?'Register candidate':editor.kind==='edit-registration'?'Edit registration':'Edit mobilisation record'
      body=<CandidateRecordForm editor={editor} store={store} scope={mobilisationScope} register={register} readOnly={!canEditPage('Mobilisation')} close={close} save={async command=>{
        if(workflowRevision===null||workflowRevision<0)throw Error('The register could not be opened.')
        const next=await saveRegister(store,register,command,()=>verifyWorkflowRevision(workflowRevision))
        setStore(next.store)
        setRegister(next.register)
        close()
        requestAnimationFrame(()=>{
          if(next.readyName)notify(tx('Saved. {name} is now ready for registration.').replace('{name}',next.readyName))
          else if(command.kind==='edit-mobilisation'||command.kind==='edit-registration')notify('Candidate record updated successfully')
          else notify(command.kind==='add'?'Add candidate':command.kind==='import'?'Upload target list':'Register candidate',true)
        })
      }}/>
    }else if(item.kind==='attendance'){
      title='Take attendance'
      body=<AttendanceForm store={store} batches={item.batch?store.batches.filter(batch=>batch.id===item.batch):scope.batches} initialBatch={item.batch} close={close} save={(next,message)=>{setStore(next);close();requestAnimationFrame(()=>notify(message))}}/>
    }else if(item.kind==='form'){
      title=item.action.title;body=<ActionForm action={item.action} store={store} scope={item.defaults?.record?base:scope} defaults={item.defaults} close={close} save={s=>{setStore(s);close();requestAnimationFrame(()=>notify(item.action.title,true))}}/>
    }else if(item.kind==='detail'){
      const {detail:d}=item
      const p=store.people.find(p=>p.key===d.id), b=store.batches.find(b=>b.id===d.id), e=store.employers.find(e=>e.id===d.id)
      if(d.kind==='person'&&p){title=p.name||candidateNumber(p)||mobilisationId(p);subtitle=(page==='Mobilisation'?mobilisationId(p):candidateNumber(p))+' · CANDIDATE RECORD';body=<ParticipantDetail p={p} store={store} scope={scope} page={page} start={start} canEditPage={canEditPage}/>}
      if(d.kind==='batch'&&b){title=b.id;subtitle='BATCH WORKSPACE';body=<BatchDetail batch={b} scope={scope} store={store} open={openDetail} start={start} notify={notify} openAttendance={()=>push({kind:'attendance',batch:b.id})} canEdit={canEditPage('Training')}/>}
      if(d.kind==='employer'&&e){title=e.name;subtitle=e.id+' · EMPLOYER PROFILE';body=<EmployerDetail employer={e} scope={scope} store={store} open={openDetail} start={start} notify={notify} canEdit={canEditPage('Employers')}/>}
    }else if(item.kind==='metric'){
      const m=cards[item.index];title=numbered(page,item.index+1,m.name);subtitle='KPI DRILL-DOWN'
      body=<><p className="drawer-explainer">{m.detail}</p>{m.den!==undefined&&<p className="drawer-stat"><strong>{integer(m.num??0)} / {integer(m.den)}</strong> · Numerator / denominator</p>}
      {m.milestone?participantTable(m.milestone+'-month follow-up cohort',m.eligibleRecords??[],'Placement & Retention',m.milestone):m.batchRecords?<Table title="Contributing batches" {...batchRecords(m.batchRecords,scope,openDetail)} compact notify={notify}/>:m.employerRecords?<Table title="Contributing employers" {...employerRecords(m.employerRecords,scope,openDetail)} compact notify={notify}/>:participantTable('Contributing candidates',m.records??[],page==='Employers'?'Overview':page)}</>
    }else if(item.kind==='task'){
      const task=baseTasks.find(t=>t.name===item.name);title=item.name;subtitle='ACTION QUEUE'
      const actionPage=PAGES.find(p=>p===task?.page)??'Overview'
      body=<><button className="button secondary drawer-jump" onClick={()=>go(actionPage)}>Open {titles[actionPage]} <ArrowRight size={15}/></button>{task?.batchRecords?<Table title="Batches to review" {...batchRecords(task.batchRecords,scope,openDetail)} compact notify={notify}/>:participantTable('Candidates to review',task?.records??[],actionPage)}</>
    }else if(item.kind==='quality'){
      title=item.name;subtitle='DATA QUALITY';body=<><QualityIntro/>{participantTable('Records to review',dataQuality(scope).find(([name])=>name===item.name)?.[1]??[])}</>
    }else if(item.kind==='queue'){
      title='Action queue';body=<Attention scope={scope} role={role} open={showTask} all={close}/>
    }else if(item.kind==='report'){
      title='Candidate records';subtitle='COHORT WORKSPACE';body=participantTable('Candidates in current scope',scope.people)
    }else{
      title='About this workspace';body=<div className="about-copy"><p>Livelihood IDS is a demonstration of the Voice of Needy Foundation candidate journey and programme operations. Every candidate, employer, score and salary shown is fictional.</p><p>Filters use first-contact cohorts and a reporting cutoff. Retention keeps every candidate who joined and is due at a milestone, including unreachable or unverified candidates. All edits are kept in this session and reset on reload.</p><p>Role previews adjust action priorities and which records you can edit.</p></div>
    }
    if(!body)body=<Empty title="Record unavailable" detail="Return to the records and choose another item."/>
    const key=item.kind+(item.kind==='detail'?item.detail.id:item.kind==='form'?item.action.title:item.kind==='task'||item.kind==='quality'?item.name:'')
    return <Drawer key={key} title={title||'Record'} subtitle={subtitle} close={close} modal={item.kind==='form'||item.kind==='attendance'||item.kind==='candidate-record'||item.kind==='workflow'} notices={notificationRegion}>{overlay.length>1&&<button className="back-link" onClick={close}>‹ Back to previous view</button>}{body}</Drawer>
  }
  if(workflowRevision===null)return <div className="loading-page" role="status"><Logo/><span className="spinner"/> {tx('Loading register…')}</div>
  return <LanguageProvider value={{language,tx}}><>
    <Sidebar page={page} go={go} open={mobile} close={()=>setMobile(false)} about={()=>{push({kind:'about'});setMobile(false)}} tx={tx} collapsed={navCollapsed} toggle={()=>setNavCollapsed(value=>!value)}/>
    <div className={'app '+(navCollapsed?'nav-collapsed':'')}>
      <header className="topbar">
        <button className="icon-button hamburger" aria-label="Open menu" aria-controls="workspace-navigation" aria-expanded={mobile} onClick={()=>setMobile(true)}><Menu size={22}/></button>
        <div className="top-actions">
          <span className="demo-pill"><FlaskConical size={14}/> {tx('Demo data')}</span>
          <div className="language-toggle" role="group" aria-label="Language"><button aria-pressed={language==='en'} onClick={()=>setLanguage('en')}>EN</button><button aria-pressed={language==='kn'} onClick={()=>setLanguage('kn')}>ಕನ್ನಡ</button></div>
          <label className="role"><span className="avatar">{role.split(' ').filter(word=>word!=='&').map(word=>word[0]).join('').slice(0,2)}</span><span className="role-text"><small>{tx('Viewing as')}</small><span>{tx(role)}</span></span><ChevronDown size={14}/><select aria-label={tx('Preview role')} value={role} onChange={e=>{const r=ROLES.find(r=>r===e.target.value);if(r&&r!==role){setRole(r);setOverlay([])}}}>{ROLES.map(r=><option key={r} value={r}>{tx(r)}</option>)}</select></label>
        </div>
      </header>
      <FiltersBar key={page+language} page={page} filters={filters} set={updateFilters} store={store} clear={()=>setFilters({...FILTERS,fy:'2026–27'})} tx={tx}/>
      <main id="main-content">
        {workflowRevision<0&&<p className="inline-error" role="alert">{tx('The register could not be opened.')}</p>}
        <Hero page={page} tx={tx}/>
        <div className="section-heading"><div><h2>{tx('Key indicators')}</h2></div>
          {canEdit&&page==='Assessment'&&<button className="button primary" onClick={()=>start(actions.find(a=>a.title==='Record assessment')!)}><Plus size={17}/> {tx('Record assessment')}</button>}
          {canEdit&&page==='Employers'&&<button className="button primary" onClick={()=>void startWorkflow('employer')}><Plus size={17}/> {tx('Add employer')}</button>}
        </div>
        {!canEdit&&<div className="read-only-banner"><ShieldCheck size={17}/><span><strong>{tx('View only')}</strong> · {tx('You have view access on this page.')}</span></div>}
        {page==='Assessment'&&<div className="warning"><CircleHelp size={19}/><div><strong>{tx('Assessment definition pending')}</strong><p>{tx('Agree comparable instruments and improvement thresholds before treating these results as official.')} {tx('The demo currently uses')} {store.threshold} {tx('points.')}</p></div>{canEdit&&<button className="button secondary" onClick={()=>start(actions[actions.length-1])}>{tx('Configure threshold')}</button>}</div>}
        <section className="metric-grid" aria-label={page+' key indicators'}>{numberedCards.map((m,i)=>{const Icon=metricIcons[i%8];const readinessKey=page==='Employment Readiness'?['profile','documents','resume','ready'][i]:'';return <MetricCard key={m.name} m={m} icon={<Icon size={17}/>} colour={metricColours[i%8]} page={page} simple={page==='Overview'} targetTotal={page==='Mobilisation'?scope.people.length:undefined} onClick={page==='Overview'?undefined:page==='Employment Readiness'?()=>setReadinessFilter(readinessKey):()=>push({kind:'metric',index:i})}/>})}</section>
        {page==='Overview'?<>
          <div className="overview-journey-layout"><JourneyPanel title={numbered(page,5,'Candidate journey')} scope={scope} select={chartSelect} page={page}/><div className="demographic-stack">{charts.slice(2,4).map((spec,i)=><BarPanel key={spec.title} spec={{...spec,title:numbered(page,6+i,spec.title),unit:'%',rows:spec.rows.map(row=>({...row,second:row.value??0,value:scope.people.length?100*(row.value??0)/scope.people.length:0}))}} select={chartSelect} page={page}/>)}</div></div>
          <MoreInsights title={tx('More candidate profile')} detail={tx('District and education views')}><div className="chart-grid">{charts.slice(4).map((spec,i)=><BarPanel key={spec.title} spec={{...spec,title:numbered(page,8+i,spec.title)}} select={chartSelect} page={page}/>)}</div></MoreInsights>
          <TrendPanel title={numbered(page,10,'Monthly program activity')} scope={scope} select={chartSelect} page={page}/>
          <div className="chart-grid">{charts.slice(0,2).map((spec,i)=><BarPanel key={spec.title} spec={{...spec,title:numbered(page,11+i,spec.title)}} select={chartSelect} page={page}/>)}</div>
        </>:page==='Mobilisation'?<><MobiliserTargets title={numbered(page,5,'Mobiliser monthly targets')} scope={scope} canEdit={canEdit} start={start} tx={tx}/><div className="chart-grid">{charts.map((spec,index)=>{const titled={...spec,title:numbered(page,6+index,spec.title)};return spec.title.includes('Registration funnel')?<FunnelPanel key={spec.title} title={titled.title} spec={titled}/>:<BarPanel key={spec.title} spec={titled} select={chartSelect} page={page}/>})}</div><MobilisationTables scope={mobilisationScope} store={store} register={register} open={editor=>push({kind:'candidate-record',editor})} notify={notify} canEdit={canEdit} storageError={initialRegister.error}/></>
        :page==='Training'?<>
          <TrainingSummary scope={scope} action={canEdit?<button className="button primary" onClick={()=>void startWorkflow('completion')}>{tx('Mark session / module complete')}</button>:undefined}/>
          <AttendanceByDay scope={scope} action={canEdit?<button className="button secondary" onClick={()=>void startWorkflow('attendance')}>{tx('Take attendance')}</button>:undefined}/>
          <TrainingOperations scope={scope}/>
          <Table title={numbered(page,8,'Batches and enrollment')} {...editRows(batchRecords(scope.batches,scope,openDetail),'batch')} plainFirst staticRows showEdit={canEdit} notify={notify} action={canEdit?<div className="page-actions">
            <button className="button secondary" onClick={()=>void startWorkflow('batch')}>{tx('Create batch')}</button>
            <button className="button primary" onClick={()=>void startWorkflow('enrollment')}><Plus size={16}/> {tx('Enroll candidate')}</button>
          </div>:undefined}/>
          {registerFor('Training')}
        </>
        :page==='Assessment'?<><div className="chart-grid">{numberedCharts.slice(0,4).map(spec=><BarPanel key={spec.title} spec={spec} select={chartSelect} page={page}/>)}</div><div className="chart-grid">{numberedCharts.slice(4).map(spec=><BarPanel key={spec.title} spec={spec} select={chartSelect} page={page}/>)}</div>{canEdit&&<AssessmentBatchEntry scope={scope} store={store} saveStore={saveStore}/>}<Table title={numbered(page,12,'Batches')} {...batchRecords(scope.batches,scope,openDetail)} notify={notify}/></>
        :page==='Employment Readiness'?<><div className="chart-grid"><BarPanel spec={{...charts[0],title:numbered(page,5,charts[0].title)}} select={chartSelect} page={page}/><BarPanel spec={{...charts[2],title:numbered(page,6,charts[2].title),primary:'Placement-ready',second:'Due candidates'}} select={chartSelect} page={page}/><BarPanel spec={{...charts[3],title:numbered(page,7,charts[3].title)}} select={chartSelect} page={page}/></div><div className="readiness-quick"><strong>Quick filters</strong>{[['profile','Incomplete profiles'],['documents','Unverified documents'],['resume','Missing resumes']].map(([key,label])=><button key={key} aria-pressed={readinessFilter===key} onClick={()=>setReadinessFilter(readinessFilter===key?'':key)}>{label}</button>)}</div><Table title={numbered(page,8,'Candidate readiness')} {...editRows(personRecords(readinessPeople,scope,store,openDetail,page),'readiness')} plainFirst staticRows showEdit={canEdit} notify={notify} action={canEdit?<button className="button primary" onClick={()=>void startWorkflow('readiness')}>{tx('Update candidate readiness')}</button>:undefined}/>{registerFor('Employment Readiness')}</>
        :page==='Placement & Retention'?<><div className="workflow-heading"><div><span>Placement workflow</span><h2>Placement opportunities and outcomes</h2></div></div><div className="chart-grid"><FunnelPanel title={numbered(page,5,charts[0].title)} spec={charts[0]}/>{charts.slice(1,7).map((spec,index)=><BarPanel key={spec.title} spec={{...spec,title:numbered(page,6+index,spec.title)}} select={chartSelect} page={page}/>)}</div><Table title={numbered(page,12,'Placement records')} {...editRows(placementAttemptRecords(scope,store,openDetail),'placement')} plainFirst staticRows showEdit={canEdit} notify={notify} action={canEdit?<button className="button primary" onClick={()=>void startWorkflow('placement')}>{tx('Add Placement Record')}</button>:undefined}/><div className="workflow-heading retention"><div><span>Post-placement follow-up</span><h2>Retention and employment status</h2></div></div><div className="retention-group"><RetentionPanel title={numbered(page,13,'Employment retention by milestone')} scope={scope} select={chartSelect} page={page}/><div className="chart-grid"><BarPanel spec={{...charts[7],title:numbered(page,14,charts[7].title)}} select={chartSelect} page={page}/><BarPanel spec={{...charts[8],title:numbered(page,15,charts[8].title)}} select={chartSelect} page={page}/></div></div><Table title={numbered(page,16,'Follow-up records')} {...editRows(followupRecords(scope,openDetail),'followup')} plainFirst staticRows showEdit={canEdit} notify={notify} action={canEdit?<button className="button primary" onClick={()=>void startWorkflow('followup')}>{tx('Add Follow-up Record')}</button>:undefined}/>{registerFor('Placement & Retention')}</>
        :page==='Employers'?<><div className="chart-grid">{numberedCharts.map(spec=><BarPanel key={spec.title} spec={spec} select={chartSelect} page={page}/>)}</div><Table title={numbered(page,13,'Employer pipeline')} {...employersForPage()} plainFirst staticRows showEdit={canEdit} notify={notify}/>{registerFor('Employers')}</>:null}
        <footer className="main-footer"><span>Voice of Needy Foundation · Livelihood Integrated Data System</span><span><FlaskConical size={14}/> All records and figures are fictional.</span></footer>
      </main>
    </div>
    {drawer()}
    {!currentOverlay&&notificationRegion}
  </></LanguageProvider>
}
class ErrorBoundary extends Component<{children:ReactNode},{error:boolean}>{
  state={error:false}
  static getDerivedStateFromError(){return {error:true}}
  render(){return this.state.error?<div className="error-page"><CircleHelp size={32}/><h1>Dashboard unavailable</h1><p>Reload to start a fresh demonstration session.</p><button className="button primary" onClick={()=>location.reload()}><RotateCcw size={16}/> Reload dashboard</button></div>:this.props.children}
}
const App=lazy(async()=>({default:Dashboard}))
createRoot(document.getElementById('root')!).render(<ErrorBoundary><Suspense fallback={<div className="loading-page" role="status"><Logo/><span className="spinner"/> Loading the demo workspace…</div>}><App/></Suspense></ErrorBoundary>)
