import {ASSESSMENT_ENABLED} from './features'
import {useState} from 'react'
import {CalendarDays,ClipboardList,Plus} from 'lucide-react'
import {CHECKS,DOMAINS,MILESTONES,SUITABILITY,current,fmtDate,month} from './data'
import type {Batch,Employer,Event,Milestone,Participant,Store} from './data'
import {absence,assessments,attendance,days,happened,improvement,retention,status} from './metrics'
import type {Page,Scope} from './metrics'
import {batchSummary,latestStatus,suitability} from './analytics'
import {Badge,Empty,Table,integer,valueText} from './components'
import type {Column,RecordRow} from './components'
import {ACTIONS,quickAction,recordActions} from './actions'
import type {Action} from './actions'
import {useLanguage} from './i18n'
import {useSave} from './save'

export type Detail={kind:'person'|'batch'|'employer';id:string}
type Open=(d:Detail)=>void
type Start=(action:Action,defaults?:Record<string,string>)=>void
const cols=(fields:[string,string,boolean?][]):Column[]=>fields.map(([key,label,status])=>({key,label,status}))
const participant=cols([['name','Candidate name'],['id','Candidate ID'],['centre','Centre'],['batch','Batch'],['district','District'],['status','Stage',true],['quality','Verification',true]])
const mobil=cols([['name','Candidate name'],['id','Candidate ID'],['phone','Phone'],['mobiliser','Mobiliser'],['date','Assigned date'],['stage','Stage',true],['documents','Documents',true],['ready','Registration readiness',true],['next','Next follow-up'],['registration','Registration',true],['centre','Centre'],['batch','Batch']])
const assess=cols([['name','Candidate name'],['id','Candidate ID'],['batch','Batch'],['centre','Centre'],['base','Baseline'],['end','Endline'],['gain','Score change'],['profile','Profile',true],['reason','Missing reason'],['quality','Verification',true]])
const ready=cols([['name','Candidate name'],['id','Candidate ID'],['batch','Batch'],['centre','Centre'],['profile','Profile',true],['documents','Documents',true],['resume','Resume',true],['interview','Interview prep',true],['gate','Readiness',true],['vacancy','Vacancy mapping'],['quality','Verification',true]])
const place=cols([['name','Candidate name'],['id','Candidate ID'],['batch','Batch'],['employer','Employer'],['role','Role'],['interview','Interview date'],['result','Interview result'],['offer','Offer status'],['joining','Joining date'],['verify','Joining verification',true],['suitability','Suitability',true],['latest','Employment status',true],['next','Next follow-up'],['milestone','Next milestone']])
const appearances=cols([['candidate','Candidate ID'],['batch','Batch'],['centre','Centre'],['date','Appearance date'],['employer','Employer'],['role','Role'],['outcome','Outcome',true],['income','Income'],['reason','Rejection reason'],['next','Next step']])
const followups=cols([['candidate','Candidate ID'],['batch','Batch'],['milestone','Milestone'],['due','Due date'],['date','Recorded date'],['status','Employment status',true],['same','Same employer'],['income','Current income'],['reason','Reason for leaving'],['next','Next step']])
const batches=cols([['id','Batch ID'],['centre','Centre'],['project','Project'],['start','Start date'],['end','Planned end'],['seats','Batch size'],['enrolled','Registered'],['active','Active'],['completed','Completed'],['dropped','Dropped out'],['sessions','Sessions completed'],['attendance','Attendance'],['status','Batch status',true]])
const comparisons=cols([['id','Batch ID'],['centre','Centre'],['project','Project'],['completion','Training completion'],['placement','Placed'],['retention','Retained'],['status','Batch status',true]])
const employers=cols([['id','Employer ID'],['name','Company'],['location','Location'],['status','Manual status',true],['auto','Automated status',true],['engagement','Last engagement'],['days','Days since engagement'],['roles','Current roles'],['vacancies','Open positions'],['access','Accessibility considerations'],['mapped','Candidates mapped'],['interviews','Interviews'],['joinings','Verified joinings'],['quality','Verification',true],['next','Next action']])
const miss='Missing data'
const listed=(v:string)=>v||miss
const readyStatus=(p:Participant,check:typeof CHECKS[number],at:string)=>happened(p.checks[check]??'',at)?'Complete':'Missing data'
const score=(p:Participant,phase:'Baseline'|'Endline',at:string)=>{
  const last=assessments(p,phase,at).at(-1)
  return last?Math.round(Object.values(last.scores).reduce((sum,n)=>sum+n,0)/Object.keys(last.scores).length):'Missing data'
}
export function personRecords(people:Participant[],scope:Scope,store:Store,open:Open,page:Page,milestone?:Milestone){
  const {at}=scope
  const columns=page==='Mobilisation'?mobil:page==='Assessment'?assess:page==='Employment Readiness'?ready:page==='Placement & Retention'?place:participant
  const rows:RecordRow[]=[...people].sort((a,b)=>b.contacted.localeCompare(a.contacted)||b.candidateId.localeCompare(a.candidateId)).map(p=>{
    const stage=status(p,at)
    const values:RecordRow['values']={name:p.name||'Demo candidate',id:p.candidateId,centre:listed(p.centre),batch:listed(p.batch),district:listed(p.district),status:stage,quality:p.quality}
    let rowStatus=stage as string
    if(page==='Mobilisation'){
      const documents=happened(p.checks['Documents verified']??'',at)?'Verified':'Pending'
      const registration=happened(p.registered,at)?'Registered':p.response==='Interested'?'Not registered':'Not ready'
      const ready=p.response==='Interested'&&p.eligibility==='Eligible'&&documents==='Verified'&&!happened(p.registered,at)?'Ready':'Not ready'
      rowStatus=registration
      const stageNo=happened(p.enrolled,at)?'4':documents==='Verified'&&p.response==='Interested'?'3':Boolean(p.contactOutcome)||p.response!=='Pending'?'2':'1'
      Object.assign(values,{phone:p.phone||'—',date:p.contacted,mobiliser:listed(p.mobiliser),stage:stageNo,documents,ready,next:p.nextContact||'—',registration})
    }
    if(page==='Assessment'){
      rowStatus=assessments(p,'Endline',at).length?'Endline recorded':happened(p.trained,at)?'Missing data':'Not yet due'
      const gain=improvement(p,at)
      Object.assign(values,{base:score(p,'Baseline',at),end:rowStatus==='Endline recorded'?score(p,'Endline',at):rowStatus,gain:gain===null?'—':Number(gain.toFixed(1)),profile:readyStatus(p,'Individual profile',at),reason:p.missingAssessment||(rowStatus==='Missing data'?miss:'—')})
    }
    if(page==='Employment Readiness'){
      rowStatus=happened(p.match,at)?'Mapped':happened(p.ready,at)?'Ready':'Needs review'
      Object.assign(values,{profile:readyStatus(p,'Individual profile',at),documents:readyStatus(p,'Documents verified',at),resume:readyStatus(p,'Current resume',at),interview:readyStatus(p,'Interview preparation',at),gate:rowStatus,vacancy:p.role||'—'})
    }
    if(page==='Placement & Retention'){
      rowStatus=milestone?retention(p,milestone,at):latestStatus(p,at)
      const nextMilestone=milestone??(p.joining?MILESTONES.find(n=>['Missing data','Not yet due','Unreachable','Unverified'].includes(retention(p,n,at))):undefined)
      Object.assign(values,{employer:store.employers.find(e=>e.id===p.employer)?.name??'—',role:p.role||'—',interview:p.interview||'—',result:p.interviewResult||'—',offer:happened(p.offer,at)?'Received · '+p.offer:'Pending',joining:happened(p.joining,at)?p.joining:'—',verify:happened(p.verified,at)?'Verified':happened(p.joining,at)?'Unverified':'Not yet due',suitability:happened(p.joining,at)?suitability(p):'Not yet due',latest:rowStatus,next:p.nextFollow||'—',milestone:nextMilestone?nextMilestone+' months · '+month(p.joining,nextMilestone):'—'})
    }
    return {id:p.key,status:rowStatus,values,open:()=>open({kind:'person',id:p.key})}
  })
  return {columns,rows}
}
export function mobilisationRecords(people:Participant[],scope:Scope,store:Store,open:Open){
  const uniqueById=new Map<string,Participant>()
  for(const person of people){
    const id=person.candidateId.trim().toUpperCase()||person.key
    const previous=uniqueById.get(id)
    if(!previous||(!happened(previous.registered,scope.at)&&happened(person.registered,scope.at)))uniqueById.set(id,person)
  }
  const {columns,rows}=personRecords([...uniqueById.values()],scope,store,open,'Mobilisation')
  return {
    columns:[columns[0],{key:'status',label:'Status',status:true},...columns.slice(1)],
    rows:rows.map(row=>{
      const status=row.status==='Registered'?'Registered':'Mobilised'
      return {...row,status,values:{...row.values,status}}
    })
  }
}

export function batchRecords(items:Batch[],s:Scope,open:Open,compare=false){
  return {columns:compare?comparisons:batches,rows:[...items].sort((a,b)=>b.start.localeCompare(a.start)).map((b):RecordRow=>{
    const summary=batchSummary(b,s)
    const values:RecordRow['values']={id:b.id,centre:b.centre,project:b.project,start:b.start,end:b.end,seats:b.seats,enrolled:summary.rows.length,active:summary.active,completed:summary.completed,dropped:summary.dropped,sessions:summary.sessions+' / '+b.sessions.length,attendance:valueText(summary.attendance,'%'),status:summary.status}
    if(compare){
      const registered=summary.rows.length
      const placed=summary.rows.filter(p=>happened(p.verified,s.at)).length
      const retained=summary.rows.filter(p=>retention(p,12,s.at)==='Same employer'||retention(p,12,s.at)==='Different employer').length
      Object.assign(values,{completion:registered?valueText(100*summary.completed/registered,'%')+' · '+summary.completed+'/'+registered:'—',placement:placed,retention:retained})
    }
    return {id:b.id,status:summary.status,values,open:()=>open({kind:'batch',id:b.id})}
  })}
}
export function placementAttemptRecords(scope:Scope,store:Store,open:Open){
  const rows=scope.placementAttempts.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(a=>({id:a.id,status:a.outcome,values:{candidate:a.candidateId,batch:a.batch,centre:a.centre,date:a.date,employer:store.employers.find(e=>e.id===a.employerId)?.name??'—',role:a.role,outcome:a.outcome,income:a.income?'₹'+a.income.toLocaleString('en-IN'):'—',reason:a.rejectionReason||'—',next:a.nextStep},open:()=>open({kind:'person',id:a.candidateKey})}))
  return {columns:appearances,rows}
}
export function followupRecords(scope:Scope,open:Open){
  const rows=scope.people.flatMap(p=>MILESTONES.flatMap(milestone=>{const f=p.followups[milestone];if(!p.joining||(!f&&month(p.joining,milestone)>scope.at))return [];const state=f?.state??'Missing data';return [{id:p.key+'-'+milestone,status:state,values:{candidate:p.candidateId,batch:p.batch||'—',milestone:milestone+' months',due:month(p.joining,milestone),date:f?.date??'—',status:state,same:f?.sameEmployer??(state==='Same employer'?'Yes':state==='Different employer'?'No':'—'),income:f?.currentIncome?'₹'+f.currentIncome.toLocaleString('en-IN'):'—',reason:f?.reasonLeaving||f?.note||'—',next:f?.nextStep||p.nextFollow||'—'},open:()=>open({kind:'person',id:p.key})}] }))
  return {columns:followups,rows:rows.sort((a,b)=>String(b.values.due).localeCompare(String(a.values.due)))}
}
export function employerRecords(items:Employer[],s:Scope,open:Open){
  return {columns:employers,rows:[...items].reverse().map((e):RecordRow=>{
    const openRoles=e.vacancies.filter(v=>current(v,s.at)), p=s.people.filter(p=>p.employer===e.id)
    const status=e.active?'Active':'Inactive'
    const last=e.engagements.filter(g=>g.date<=s.at).sort((a,b)=>a.date.localeCompare(b.date)).at(-1)?.date??''
    return {id:e.id,status,values:{id:e.id,name:e.name,location:e.location,status,auto:'Window pending',engagement:last||'—',days:last?days(last,s.at):'—',roles:[...new Set(openRoles.map(v=>v.role))].join(', ')||'—',vacancies:openRoles.reduce((n,v)=>n+v.seats,0),access:[...new Set(openRoles.map(v=>v.access))].join(', ')||'—',mapped:p.filter(p=>happened(p.match,s.at)).length,interviews:p.filter(p=>Boolean(p.interview)).length,joinings:p.filter(p=>happened(p.verified,s.at)).length,quality:e.quality,next:e.next||'—'},open:()=>open({kind:'employer',id:e.id})}
  })}
}
function Timeline({events}:{events:Event[]}){
  return events.length?<ol className="timeline">{[...events].sort((a,b)=>a.date.localeCompare(b.date)).map(e=><li key={e.id}><div><strong>{e.label}</strong><time>{fmtDate(e.date)}</time></div>{e.note&&<p>{e.note}</p>}</li>)}</ol>:<Empty title="No events recorded" detail="New updates appear in this activity history."/>
}
const stepEvent=(id:string,date:string,label:string,note?:string):Event[]=>date?[{id,date,label,note}]:[]
function QuickButtons({actions,start,defaults}:{actions:Action[];start:Start;defaults?:Record<string,string>}){
  return <div className="quick-actions">{actions.map((a,i)=><button key={a.title} className={'button '+(i===0?'primary':'secondary')} onClick={()=>start(a,defaults)}>{i===0&&<Plus size={15}/>} {a.title}</button>)}</div>
}
function Tabs({tabs,selected,set}:{tabs:string[];selected:string;set:(v:string)=>void}){
  return <div className="detail-tabs" aria-label="Drawer views">{tabs.map(t=><button key={t} aria-pressed={selected===t} onClick={()=>set(t)}>{t}</button>)}</div>
}
export function ParticipantDetail({p,store,scope,page,start,canEditPage}:{p:Participant;store:Store;scope:Scope;page:Page;start:Start;canEditPage:(page:Page)=>boolean}){
  const {tx}=useLanguage()
  const [tab,setTab]=useState(page==='Employment Readiness'?'Readiness':page==='Assessment'&&ASSESSMENT_ENABLED?'Assessments':page==='Placement & Retention'?'Follow-ups':page==='Mobilisation'?'Mobilisation':'Timeline')
  const {at}=scope
  const events=[
    ...stepEvent('contact',p.contacted,'Mobilisation · first contact',p.source),
    ...stepEvent('registered',p.registered,'Registration completed'),
    ...stepEvent('enrolled',p.enrolled,'Enrolled to centre and batch',p.batch),
    ...stepEvent('trained',p.trained,'Training completed',valueText(attendance(p,at),'%')+' attendance'),
    ...stepEvent('drop',p.dropout,'Training dropout',p.dropoutReason),
    ...stepEvent('reentry',p.reentry,'Training re-entry',p.previousBatches.join(', ')),
    ...p.assessments.map(a=>({id:a.id,date:a.date,label:a.phase+' assessment'})),
    ...stepEvent('ready',p.ready,'Readiness signed off'),
    ...stepEvent('match',p.match,'Matched to vacancy',p.role),
    ...stepEvent('interview',p.interview,'Employer interview',p.interviewResult),
    ...stepEvent('offer',p.offer,'Offer received',p.role),
    ...stepEvent('join',p.joining,'Started employment',store.employers.find(e=>e.id===p.employer)?.name),
    ...stepEvent('verified',p.verified,'Job joining verified'),
    ...MILESTONES.flatMap(n=>{const f=p.followups[n];return f?stepEvent(f.id,f.date,n+'-month follow-up · '+f.state,f.note):[]}),
    ...p.events
  ].filter(x=>x.date<=at)
  const available=recordActions(page,'person')
  const canEdit=canEditPage(page)
  const allActions=available.length||!canEditPage('Mobilisation')?available:recordActions('Mobilisation','person')
  return <>
    <div className="detail-badges"><Badge>{status(p,at)}</Badge><Badge>{p.quality}</Badge>{p.duplicate&&<Badge>Possible duplicate</Badge>}</div>
    <dl className="details-grid"><div><dt>Candidate name</dt><dd>{p.name||'Demo candidate'}</dd></div><div><dt>Phone</dt><dd>{p.phone||'—'}</dd></div><div><dt>Candidate ID</dt><dd>{p.candidateId}</dd></div><div><dt>Centre / batch</dt><dd>{listed(p.centre)} · {listed(p.batch)}</dd></div><div><dt>District</dt><dd>{listed(p.district)}</dd></div><div><dt>Next action</dt><dd>{fmtDate(p.nextFollow||p.nextContact)}</dd></div></dl>
    {canEdit?<QuickButtons actions={available.slice(0,1).concat(quickAction)} start={start} defaults={{record:p.key,employer:p.employer}}/>:<p className="read-only-note"><strong>{tx('View only')}</strong> · {tx('You have view access on this page.')}</p>}
    <Tabs tabs={['Mobilisation','Registration','Timeline','Readiness',...(ASSESSMENT_ENABLED?['Assessments']:[]),'Follow-ups',...(canEdit?['Actions']:[])]} selected={tab} set={setTab}/>
    {tab==='Mobilisation'&&<div className="checklist"><div><span><strong>Assigned mobiliser</strong><small>{fmtDate(p.contacted)}</small></span><Badge>{p.mobiliser||'Unassigned'}</Badge></div><div><span>Latest response</span><Badge>{p.contactOutcome||p.response}</Badge></div><div><span>Documents</span><Badge>{happened(p.checks['Documents verified']??'',at)?'Verified':'Pending'}</Badge></div><div><span>Next follow-up</span><strong>{fmtDate(p.nextContact)}</strong></div>{canEditPage('Mobilisation')&&<QuickButtons actions={recordActions('Mobilisation','person').filter(a=>a.title!=='Register candidate').slice(0,4)} start={start} defaults={{record:p.key}}/>}</div>}
    {tab==='Registration'&&(p.registration?<div className="checklist"><div><span>Admission number</span><strong>{p.registration.admissionNo}</strong></div><div><span>Registration date</span><strong>{fmtDate(p.registration.date)}</strong></div><div><span>Residential facility</span><Badge>{p.registration.residenceRequired}</Badge></div><div><span>Rules acknowledged</span><Badge>{p.registration.rulesAcknowledged}</Badge></div><div><span>Media consent</span><Badge>{p.registration.mediaConsent}</Badge></div><div><span>Manager approval</span><Badge>{p.registration.managerApproval}</Badge></div>{canEditPage('Mobilisation')&&<QuickButtons actions={recordActions('Mobilisation','person').filter(a=>a.title==='Register candidate')} start={start} defaults={{record:p.key,name:p.name,phone:p.phone}}/>}</div>:<><Empty title="Registration not completed" detail="Verify documents and record an interested response before registration."/>{canEditPage('Mobilisation')&&<QuickButtons actions={recordActions('Mobilisation','person').filter(a=>a.title==='Register candidate')} start={start} defaults={{record:p.key,name:p.name,phone:p.phone}}/>}</>)}
    {tab==='Timeline'&&<Timeline events={events}/>}
    {tab==='Readiness'&&<div className="checklist">{p.preferences&&<dl className="details-grid"><div><dt>Preferred role</dt><dd>{p.preferences.role}</dd></div><div><dt>Preferred location</dt><dd>{p.preferences.location}</dd></div><div><dt>Relocation</dt><dd>{p.preferences.relocation}</dd></div><div><dt>Travel or accommodation</dt><dd>{p.preferences.travel}</dd></div><div><dt>Workplace support</dt><dd>{p.preferences.access}</dd></div></dl>}{CHECKS.map(c=><div key={c}><span>{c}</span><Badge>{happened(p.checks[c]??'',at)?'Complete':c===CHECKS[10]?'Not recorded':'Missing data'}</Badge></div>)}{canEditPage('Employment Readiness')&&<QuickButtons actions={recordActions('Employment Readiness','person')} start={start} defaults={{record:p.key,employer:p.employer}}/>}</div>}
    {ASSESSMENT_ENABLED&&tab==='Assessments'&&<><div className="scroll-table detail-table"><table><thead><tr><th>Module</th><th>Baseline</th><th>Endline</th><th>Change</th></tr></thead><tbody>{DOMAINS.map(d=>{const base=assessments(p,'Baseline',at).at(-1)?.scores[d],end=assessments(p,'Endline',at).at(-1)?.scores[d];return <tr key={d}><td>{d}</td><td>{base??'—'}</td><td>{end??'—'}</td><td>{base!==undefined&&end!==undefined?end-base:'—'}</td></tr>})}</tbody></table></div>{p.missingAssessment&&<p className="detail-note">Missing reason · {p.missingAssessment}</p>}{canEditPage('Assessment')&&<QuickButtons actions={recordActions('Assessment','person')} start={start} defaults={{record:p.key}}/>}</>}
    {tab==='Follow-ups'&&<div className="checklist">{MILESTONES.map(n=><div key={n}><span><strong>{n} months</strong><small>{p.joining?fmtDate(month(p.joining,n)):'No joining recorded'}</small></span><Badge>{retention(p,n,at)}</Badge></div>)}{canEditPage('Placement & Retention')&&<QuickButtons actions={recordActions('Placement & Retention','person').filter(a=>['Add Follow-up Record','Schedule retention follow-up','Record workplace challenge and action','Record exit reason'].includes(a.title))} start={start} defaults={{record:p.key}}/>}</div>}
    {tab==='Actions'&&canEdit&&<QuickButtons actions={allActions.concat(quickAction)} start={start} defaults={{record:p.key,employer:p.employer}}/>}
  </>
}
export function BatchDetail({batch,scope,store,open,start,notify,saveStore,canEdit=true}:{batch:Batch;scope:Scope;store:Store;open:Open;start:Start;notify:(message:string)=>void;saveStore:(s:Store,item:string)=>void;canEdit?:boolean}){
  const [tab,setTab]=useState('Candidates')
  const summary=batchSummary(batch,scope), rows=summary.rows
  const actions=recordActions('Training','batch')
  const candidateRecords=personRecords(rows,scope,store,open,'Overview')
  candidateRecords.columns.push({key:'attendance',label:'Attendance'},{key:'gaps',label:'Record gaps',status:true})
  candidateRecords.rows.forEach(row=>{const candidate=rows.find(p=>p.key===row.id);const gaps=candidate&&[attendance(candidate,scope.at)===null?'Missing attendance':'',absence(candidate,scope.at)?'Repeated absence':'',candidate.quality!=='Verified'?'Verification gap':''].filter(Boolean);row.values.attendance=candidate?valueText(attendance(candidate,scope.at),'%'):'—';row.values.gaps=gaps?.join(', ')||'Complete'})
  return <><div className="detail-badges"><Badge>{summary.status}</Badge><span>{batch.centre} · {batch.project}</span></div><dl className="details-grid"><div><dt>Training dates</dt><dd>{fmtDate(batch.start)} – {fmtDate(batch.end)}</dd></div><div><dt>Registered / batch size</dt><dd>{rows.length} / {batch.seats}</dd></div><div><dt>Sessions completed</dt><dd>{summary.sessions} / {batch.sessions.length}</dd></div><div><dt>Attendance</dt><dd>{valueText(summary.attendance,'%')}</dd></div></dl>
    <Tabs tabs={['Candidates','Training plan']} selected={tab} set={setTab}/>
    {tab==='Candidates'&&<><Table title="Candidates" {...candidateRecords} compact notify={notify}/>{canEdit&&<BatchAttendance batch={batch} people={rows} store={store} saveStore={saveStore}/>}</>}
    {tab==='Training plan'&&<><div className="quick-actions">{canEdit&&[...new Set(batch.sessions.map(s=>s.module))].map(module=><button key={module} className="button secondary" onClick={()=>start(actions.find(a=>a.title==='Mark module complete')!,{record:batch.id,module})}>Complete {module}</button>)}</div><div className="session-table"><div className="session-head"><span>Day · module · session</span><span>Completion status</span><span>Action</span></div>{batch.sessions.length?batch.sessions.map(s=><div className="session-row" key={s.id}><strong>Day {s.day} · {s.module}<small>{s.topic}</small></strong><Badge>{s.status}</Badge>{canEdit&&s.status!=='Completed'?<button className="button secondary" onClick={()=>start(actions.find(a=>a.title==='Mark session completion or status')!,{record:batch.id,session:s.id,date:s.date,status:'Completed'})}>Mark complete</button>:<span>—</span>}</div>):<Empty title="No sessions planned" detail="Add sessions to the training plan."/>}</div></>}
  </>
}
function BatchAttendance({batch,people,store,saveStore}:{batch:Batch;people:Participant[];store:Store;saveStore:(s:Store,item:string)=>void}){
  const {tx}=useLanguage()
  const {saving,error,run}=useSave()
  const [sessionId,setSessionId]=useState(batch.sessions[0]?.id??'')
  const [present,setPresent]=useState<Record<string,boolean>>(()=>Object.fromEntries(people.map(p=>[p.key,true])))
  const session=batch.sessions.find(s=>s.id===sessionId)
  const save=()=>run(()=>{
    if(!session||!people.length)throw new Error('Choose a session with enrolled candidates.')
    const roster=new Set(people.map(person=>person.key))
    const updated=store.people.map(person=>roster.has(person.key)?{
      ...person,attendance:[...person.attendance.filter(a=>a.sessionId!==session.id),{date:session.date,sessionId:session.id,present:present[person.key]??false}].sort((a,b)=>a.date.localeCompare(b.date))
    }:person)
    saveStore({...store,people:updated},'Attendance')
  })
  return <section className="batch-attendance"><div className="batch-attendance-head"><div><h3>Session attendance</h3><p>Mark the full batch on one screen.</p></div><label>Training session<select value={sessionId} onChange={e=>setSessionId(e.target.value)}>{batch.sessions.map(s=><option key={s.id} value={s.id}>Day {s.day} · {s.module} · {s.topic}</option>)}</select></label></div><div className="attendance-list">{people.map(p=><div key={p.key}><span><strong>{p.name}</strong><small>{p.candidateId}</small></span><div className="toggle-field"><button type="button" aria-pressed={present[p.key]===true} onClick={()=>setPresent(v=>({...v,[p.key]:true}))}>Present</button><button type="button" aria-pressed={present[p.key]===false} onClick={()=>setPresent(v=>({...v,[p.key]:false}))}>Absent</button></div></div>)}</div><button className="button primary" onClick={save} disabled={saving}>{tx(saving?'Saving…':'Save session attendance')}</button>{error&&<p role="alert" className="inline-error">{tx(error)}</p>}</section>
}
export function EmployerDetail({employer,scope,store,open,start,notify,canEdit=true}:{employer:Employer;scope:Scope;store:Store;open:Open;start:Start;notify:(message:string)=>void;canEdit?:boolean}){
  const [tab,setTab]=useState('Vacancies')
  const relevant=scope.people.filter(p=>p.employer===employer.id)
  const openings=employer.vacancies.filter(v=>current(v,scope.at)).reduce((n,v)=>n+v.seats,0)
  const actions=recordActions('Employers','employer')
  return <>
    <div className="detail-badges"><Badge>{employer.active?'Active':'Inactive'}</Badge><Badge>{employer.quality}</Badge></div>
    <dl className="details-grid"><div><dt>Location</dt><dd>{employer.location}</dd></div><div><dt>Open positions</dt><dd>{integer(openings)}</dd></div><div><dt>Next action</dt><dd>{fmtDate(employer.next)}</dd></div><div><dt>Verified joinings</dt><dd>{relevant.filter(p=>happened(p.verified,scope.at)).length}</dd></div></dl>
    {canEdit&&<QuickButtons actions={actions.slice(0,3)} start={start} defaults={{record:employer.id}}/>}
    <Tabs tabs={canEdit?['Vacancies','Engagements','Candidates','Actions']:['Vacancies','Engagements','Candidates']} selected={tab} set={setTab}/>
    {tab==='Vacancies'&&<div className="checklist">{employer.vacancies.length?employer.vacancies.map(v=><div key={v.id}><span><strong>{v.role} · {v.seats} seats</strong><small>{v.location} · {v.access}</small><small>Closes {fmtDate(v.closes)} · {v.considered}</small></span><Badge>{current(v,scope.at)?'Active':v.open?'Stale':'Closed'}</Badge></div>):<Empty title="No vacancies yet" detail="Add a fictional vacancy to begin matching."/>}</div>}
    {tab==='Engagements'&&<Timeline events={[...employer.engagements,...employer.events].filter(e=>e.date<=scope.at||e.label==='Placement drive scheduled')}/>}
    {tab==='Candidates'&&<><Table title="Mapped candidates" {...personRecords(relevant,scope,store,open,'Placement & Retention')} compact notify={notify}/>{canEdit&&<QuickButtons actions={ACTIONS.Employers.filter(a=>a.target==='person')} start={start} defaults={{employer:employer.id}}/>}</>}
    {tab==='Actions'&&<QuickButtons actions={actions} start={start} defaults={{record:employer.id}}/>}
  </>
}
export function QualityIntro(){return <div className="detail-note"><ClipboardList size={17}/> Track exceptions against the underlying record and keep verification evidence dated.</div>}
