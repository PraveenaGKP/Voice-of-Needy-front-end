import {droppedOutAt} from './training.ts'
import {AS_OF, CHECKS, DOMAINS, MILESTONES, MODULES, current, day, month} from './data'
import type {Batch, Employer, Participant} from './data'
import {absence, assessments, attendance, days, happened, improvement, journey, kept, mean, metrics, readinessDue, retention, status, suitability} from './metrics'
import type {Page, Scope} from './metrics'

export type Selection = {label:string; person?:(p:Participant)=>boolean; batch?:(b:Batch)=>boolean; employer?:(e:Employer)=>boolean}
export type Row = {label:string; value:number|null; second?:number; select?:Selection}
export type ChartSpec = {title:string; subtitle:string; rows:Row[]; unit?:string; second?:string; primary?:string}
type Key = 'centre'|'batch'|'project'|'district'|'gender'|'disability'|'education'|'source'
export function group<T>(records:T[], category:(record:T)=>string, select:(label:string)=>Selection, value:(r:T[])=>number|null = r=>r.length) {
  const map=new Map<string,T[]>()
  for(const record of records){const name=category(record)||'Missing data';const items=map.get(name)??[];items.push(record);map.set(name,items)}
  return [...map.entries()].map(([label,items])=>({label,value:value(items),select:select(label)})).sort((a,b)=>(b.value??-1)-(a.value??-1))
}
export function analytics(page:Page,s:Scope,assessmentType:'Baseline'|'Endline'='Endline'):ChartSpec[] {
  const {people:p,batches:b,employers:e,at}=s
  const en=p.filter(x=>happened(x.enrolled,at)), tr=en.filter(x=>happened(x.trained,at)), ready=tr.filter(x=>happened(x.ready,at))
  const joined=p.filter(x=>happened(x.joining,at)), placement=p.filter(x=>happened(x.verified,at))
  const cand=(label:string,person:(p:Participant)=>boolean):Selection=>({label,person})
  const employer=(label:string,fn:(e:Employer)=>boolean):Selection=>({label,employer:fn,person:p=>e.some(e=>e.id===p.employer&&fn(e))})
  const by=(records:Participant[],key:Key)=>group(records,x=>x[key],v=>cand(v,x=>(x[key]||'Missing data')===v))
  const attr=(records:Participant[],fn:(p:Participant)=>string)=>group(records,fn,v=>cand(v,x=>records.includes(x)&&(fn(x)||'Missing data')===v))
  const chart=(title:string,subtitle:string,rows:Row[],unit?:string, second?:string, primary?:string):ChartSpec=>({title,subtitle,rows,unit,second,primary})
  const counts=(data:[string,(p:Participant)=>boolean][]) =>data.map(([label,fn])=>({label,value:p.filter(fn).length,select:cand(label,fn)}))
  const compare=(key:Key,records:Participant[],test:(x:Participant)=>boolean)=>by(records,key).map(r=>{
    const relevant=records.filter(x=>(x[key]||'Missing data')===r.label)
    return {...r,value:relevant.filter(test).length,second:relevant.length}
  })
  switch(page){
    case 'Overview':return [
      chart('Completed vs enrolled by centre','Training completers and enrolled candidates',compare('centre',en,x=>happened(x.trained,at)),undefined,'Enrolled','Completed'),
      chart('Project training and placement','Training completions and verified placements',compare('project',tr,x=>happened(x.verified,at)),undefined,'Trained','Placed'),
      chart('Gender representation','Unique candidates by gender',by(p,'gender')),
      chart('Disability representation','Self-reported disability categories',by(p,'disability')),
      chart('District reach','Unique candidates by home district',by(p,'district')),
      chart('Education profile','Highest recorded education level',by(p,'education'))]
    case 'Mobilisation':return [
      chart('Candidate response distribution','Normalized telecalling outcomes from the latest call',attr(p,x=>x.contactOutcome||x.response)),
      chart('Registration funnel','Each stage uses unique Candidate IDs',counts([['Assigned',()=>true],['Response recorded',x=>happened(x.registered,at)||Boolean(x.contactOutcome)||x.response!=='Pending'],['Interested',x=>happened(x.registered,at)||x.response==='Interested'],['Documents verified',x=>happened(x.registered,at)||happened(x.checks['Documents verified']??'',at)],['Ready for registration',x=>happened(x.registered,at)||(x.response==='Interested'&&x.eligibility==='Eligible'&&happened(x.checks['Documents verified']??'',at))],['Registered',x=>happened(x.registered,at)]])),
      chart('Registered candidates by gender','Gender is collected during registration',by(p.filter(x=>happened(x.registered,at)),'gender')),
      chart('Registered candidates by disability','Disability is collected during registration',by(p.filter(x=>happened(x.registered,at)),'disability'))]
    case 'Training':{
      const sessions=b.flatMap(x=>x.sessions)
      const attendanceDays=en.flatMap(x=>x.attendance.filter(a=>a.date<=at).map(a=>({...a,n:a.day??days(x.enrolled,a.date)+1})))
      const recentDays=[1,6,11,16,21,26,31,36,41]
      return [
        chart('Curriculum delivery','Completed sessions against the approved plan',MODULES.map(label=>({label,value:sessions.filter(x=>x.module===label&&x.status==='Completed'&&x.date<=at).length,second:sessions.filter(x=>x.module===label).length,select:{label,batch:x=>x.sessions.some(t=>t.module===label&&t.status==='Completed'&&t.date<=at),person:x=>b.some(y=>y.id===x.batch&&y.sessions.some(t=>t.module===label&&t.status==='Completed'&&t.date<=at))}})),undefined,'Planned','Completed'),
        chart('Attendance by training day','Present share of logged attendance on selected days',recentDays.map(n=>({label:'Day '+n,value:mean(attendanceDays.filter(a=>a.n===n).map(a=>a.present?100:0)),select:cand('Day '+n,x=>x.attendance.some(a=>a.date<=at&&days(x.enrolled,a.date)===n-1))})),'%'),
        chart('Batch completion','Registered candidates and training completers',compare('batch',en,x=>happened(x.trained,at)).sort((a,b)=>b.label.localeCompare(a.label)).slice(0,8),undefined,'Registered','Completed'),
        chart('Attendance distribution','Attendance bands among registered candidates',attr(en,x=>{const a=attendance(x,at);return a===null?'Missing data':a<60?'Below 60%':a<75?'60–74%':a<90?'75–89%':'90–100%'})),
        chart('Dropout reasons','Reasons recorded when leaving training',attr(en.filter(x=>happened(x.dropout,at)),x=>x.dropoutReason)),
        chart('Centre training performance','Completers and registered candidates by centre',compare('centre',en,x=>happened(x.trained,at)),undefined,'Registered','Completed')]
    }
    case 'Assessment':{
      const paired=tr.filter(x=>improvement(x,at)!==null)
      const score=(phase:'Baseline'|'Endline')=>mean(paired.flatMap(x=>Object.values(assessments(x,phase,at).at(-1)?.scores??{})))
      return [
        chart('Baseline to endline movement','Mean scores for comparable paired records',[{label:'Baseline',value:score('Baseline'),select:cand('Paired baseline',x=>paired.includes(x))},{label:'Endline',value:score('Endline'),select:cand('Paired endline',x=>paired.includes(x))}],' pts'),
        chart('Improvement by domain','Average paired score change',DOMAINS.map(label=>({label,value:mean(paired.flatMap(x=>{const n=improvement(x,at,label);return n===null?[]:[n]})),select:cand(label,x=>improvement(x,at,label)!==null)})),' pts'),
        chart('Assessment coverage by batch',`Valid ${assessmentType.toLowerCase()} assessments / filtered candidate cohort`,compare('batch',en,x=>assessments(x,assessmentType,at).length>0).sort((a,b)=>b.label.localeCompare(a.label)).slice(0,8),undefined,'Candidate cohort','Assessed'),
        chart('Improvement threshold','Distribution of paired scores against the demo threshold',attr(paired,x=>{const n=improvement(x,at)??0;return n>=s.threshold?'Meets threshold':n>=s.threshold-3?'Near threshold':'Below threshold'})),
        chart('Missing assessment reasons','Training completers without a valid endline',attr(tr.filter(x=>!assessments(x,'Endline',at).length),x=>x.missingAssessment)),
        chart('Coverage by centre',`Valid ${assessmentType.toLowerCase()} assessments / filtered candidate cohort`,compare('centre',en,x=>assessments(x,assessmentType,at).length>0),undefined,'Candidate cohort','Assessed'),
        chart('Coverage by project',`Valid ${assessmentType.toLowerCase()} assessments / filtered candidate cohort`,compare('project',en,x=>assessments(x,assessmentType,at).length>0),undefined,'Candidate cohort','Assessed')]
    }
    case 'Employment Readiness':{
      const open=e.flatMap(e=>e.vacancies.filter(v=>current(v,at)))
      const roles=[...new Set([...open.map(v=>v.role),...tr.map(p=>p.preferences?.role).filter((role):role is string=>Boolean(role))])]
      return [
        chart('Employment readiness stages','Status of the core readiness stages among candidates due for support',counts([['Candidate profile',x=>readinessDue(x,at)&&happened(x.checks['Individual profile']??'',at)],['Documents',x=>readinessDue(x,at)&&happened(x.checks['Documents verified']??'',at)],['Resume',x=>readinessDue(x,at)&&happened(x.checks['Current resume']??'',at)],['Interview preparation',x=>readinessDue(x,at)&&happened(x.checks['Interview preparation']??'',at)],['Placement-ready',x=>readinessDue(x,at)&&happened(x.ready,at)]])),
        chart('Readiness gaps','Missing checklist items among candidates due for support',CHECKS.slice(0,-1).map(label=>{const fn=(x:Participant)=>tr.includes(x)&&!happened(x.checks[label]??'',at);return {label,value:tr.filter(fn).length,select:cand(label,fn)}}).sort((a,b)=>b.value-a.value)),
        chart('Employment readiness across batches','Placement-ready candidates / candidates due for readiness support',compare('batch',tr,x=>happened(x.ready,at)).map(row=>({...row,value:row.second?100*(row.value??0)/row.second:null})).sort((a,b)=>b.label.localeCompare(a.label)).slice(0,8),'%'),
        chart('Preferred roles selected by candidates by the end of training','Recorded preferred roles among training completers',roles.map(label=>{const fn=(x:Participant)=>(x.preferences?.role)===label;return {label,value:tr.filter(fn).length,select:cand(label,fn)}}))]
    }
    case 'Placement & Retention':return [
      chart('Placement pipeline','Selections, offers and verified joinings are distinct',counts([['Matched',x=>happened(x.match,at)],['Interview attended',x=>happened(x.interview,at)&&['Selected','Rejected','Attended'].includes(x.interviewResult)],['Selected',x=>happened(x.interview,at)&&x.interviewResult==='Selected'],['Offer received',x=>happened(x.offer,at)],['Joined',x=>happened(x.joining,at)],['Verified joining',x=>happened(x.verified,at)]])),
      chart('Placement by employer and industry','Verified job joinings',attr(placement,x=>{const employer=e.find(y=>y.id===x.employer);const index=Math.max(0,e.indexOf(employer!));const industry=['Hospitality','Retail','Healthcare'][index%3];return industry+' · '+(employer?.name??'Missing data')}).slice(0,8)),
      chart('Placement by role','Verified job joinings',attr(placement,x=>x.role)),
      chart('Placement by centre','Verified job joinings',by(placement,'centre')),
      chart('Placement by batch','Latest cohorts with verified job joinings',by(placement,'batch').sort((a,b)=>b.label.localeCompare(a.label)).slice(0,8)),
      chart('Placement by project','Verified job joinings',by(placement,'project')),
      chart('Monthly salary distribution','Fictional INR bands among joined candidates',attr(joined,x=>!x.salary?'Missing data':x.salary<15000?'Under ₹15,000':x.salary<18000?'₹15,000–17,999':x.salary<21000?'₹18,000–20,999':'₹21,000 and above')),
      chart('Job exit reasons','Recorded reasons across due milestones',attr(joined.filter(x=>MILESTONES.some(n=>retention(x,n,at)==='Exited')),x=>MILESTONES.slice().reverse().find(n=>retention(x,n,at)==='Exited') ? Object.values(x.followups).filter(f=>f.state==='Exited'&&f.date<=at).at(-1)?.note??'' : '')),
      chart('Latest employment status','Most recent follow-up outcome for joined candidates',attr(joined,x=>Object.values(x.followups).filter(f=>f.date<=at).sort((a,b)=>a.date.localeCompare(b.date)).at(-1)?.state??(retention(x,3,at)==='Not yet due'?'Not yet due':'Missing data')))]
    case 'Employers':{
      const open=e.flatMap(e=>e.vacancies.filter(v=>current(v,at)))
      const byVacancy=(key:'role'|'location'|'considered')=>group(open,v=>v[key],label=>employer(label,e=>e.vacancies.some(v=>v[key]===label&&current(v,at))),v=>v.reduce((n,v)=>n+v.seats,0))
      const engaged=(e:Employer)=>e.engagements.some(x=>x.date.slice(0,7)===at.slice(0,7)&&x.date<=at)
      return [
        chart('Employer pipeline','Employers engaged, recruiting, interviewing and hiring',([['Active',(x:Employer)=>x.active],['Engaged this month',engaged],['Open vacancies',(x:Employer)=>x.vacancies.some(v=>current(v,at))],['Interviewing',(x:Employer)=>p.some(y=>y.employer===x.id&&happened(y.interview,at))],['Verified joining',(x:Employer)=>placement.some(y=>y.employer===x.id)]] as const).map(([label,fn])=>({label,value:e.filter(fn).length,select:employer(label,fn)}))),
        chart('Monthly engagement','Active employers, by engagement status',group(e.filter(x=>x.active),x=>engaged(x)?'Engaged':'No dated engagement',label=>employer(label,x=>x.active&&(engaged(x)===(label==='Engaged'))))),
        chart('Vacancies by role','Current open positions',byVacancy('role')),
        chart('Vacancies by location','Current open positions',byVacancy('location')),
        chart('Disability types considered','Current positions by recorded employer consideration',byVacancy('considered')),
        chart('Employer-to-placement conversion','Verified joinings and candidates mapped by employer',e.map(x=>({label:x.name,value:placement.filter(p=>p.employer===x.id).length,second:p.filter(p=>p.employer===x.id&&happened(p.match,at)).length,select:employer(x.name,e=>e.id===x.id)})).sort((a,b)=>b.value-a.value).slice(0,8),undefined,'Mapped','Verified joined'),
        chart('Repeat employer trend','Employers with a verified joining this month and at least one earlier joining',Array.from({length:6},(_,i)=>month(at,i-5)).map(d=>{const m=d.slice(0,7);const fn=(x:Employer)=>placement.some(p=>p.employer===x.id&&p.verified.startsWith(m))&&placement.some(p=>p.employer===x.id&&p.verified.slice(0,7)<m);return {label:m,value:e.filter(fn).length,select:employer(m,fn)}})),
        chart('Employer follow-ups','Active employers by next action due date',group(e.filter(x=>x.active),x=>x.next&&x.next<=at?'Overdue':'On track',label=>employer(label,x=>x.active&&(Boolean(x.next&&x.next<=at)===(label==='Overdue')))))]
    }
  }
}

export function trend(s:Scope) {
  return Array.from({length:6},(_,i)=>{
    const date=month(s.at,i-5), value=date.slice(0,7)
    const ps=s.people
    const is=(d:string)=>d.startsWith(value)&&d<=s.at
    return {name:new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')),value,
      Mobilised:ps.filter(p=>is(p.contacted)).length,Registered:ps.filter(p=>is(p.registered)).length,Trained:ps.filter(p=>is(p.trained)).length,
      Placed:ps.filter(p=>is(p.verified)).length,Retained:ps.filter(p=>p.followups[12]&&is(p.followups[12].date)&&kept(p.followups[12].state)).length}
  })
}
export function tasks(s:Scope) {
  const {people:p,batches:b,at}=s
  return [
    {name:'Candidates awaiting follow-up',label:'Outreach follow-ups',page:'Mobilisation',records:p.filter(x=>x.outcome==='Pending'&&happened(x.nextContact,at)),tone:'amber'},
    {name:'Batches with unfilled seats',label:'Batches with unfilled seats',page:'Training',batchRecords:b.filter(b=>b.end>=at&&p.filter(x=>x.batch===b.id&&happened(x.enrolled,at)).length<b.seats),tone:'indigo'},
    {name:'Candidates with repeated absence',label:'Repeated absence',page:'Training',records:p.filter(x=>happened(x.enrolled,at)&&!happened(x.trained,at)&&absence(x,at)),tone:'amber'},
    {name:'Missing assessments',label:'Missing assessments',page:'Assessment',records:p.filter(x=>happened(x.trained,at)&&!assessments(x,'Endline',at).length),tone:'brick'},
    {name:'Candidates waiting for job matching',label:'Waiting for job matching',page:'Employment Readiness',records:p.filter(x=>happened(x.ready,at)&&!happened(x.match,at)),tone:'indigo'},
    {name:'Placements needing verification',label:'Unverified placements',page:'Placement & Retention',records:p.filter(x=>happened(x.joining,at)&&!happened(x.verified,at)),tone:'amber'},
    {name:'Overdue retention follow-ups',label:'Overdue retention follow-ups',page:'Placement & Retention',records:p.filter(x=>MILESTONES.some(n=>['Missing data','Unverified','Unreachable'].includes(retention(x,n,at)))),tone:'brick'},
    {name:'Incomplete or low-confidence records',label:'Low-confidence records',page:'Mobilisation',records:p.filter(x=>x.quality!=='Verified'),tone:'indigo'}
  ]
}
export function dataQuality(s:Scope){
  return [
    ['Missing candidate IDs',s.people.filter(p=>!p.participantId)],
    ['Possible duplicate candidates',s.people.filter(p=>p.duplicate)],
    ['Records without centre or batch',s.people.filter(p=>!p.centre||!p.batch)],
    ['Unverified placements',s.people.filter(p=>happened(p.joining,s.at)&&!happened(p.verified,s.at))],
    ['Missing follow-up outcomes',s.people.filter(p=>MILESTONES.some(n=>retention(p,n,s.at)==='Missing data'))]
  ] satisfies [string,Participant[]][]
}
export function batchSummary(batch:Batch,s:Scope) {
  const rows=s.people.filter(x=>x.batch===batch.id&&happened(x.enrolled,s.at))
  const completed=rows.filter(x=>happened(x.trained,s.at)&&!droppedOutAt(x,s.at)).length
  const dropped=rows.filter(x=>droppedOutAt(x,s.at)).length
  return {rows,completed,dropped,active:batch.end>=s.at?rows.length-completed-dropped:0,
    attendance:mean(rows.flatMap(x=>x.attendance.filter(a=>a.date<=s.at).map(a=>a.present?100:0))),
    sessions:batch.sessions.filter(x=>x.status==='Completed'&&x.date<=s.at).length,
    status:batch.start>s.at?'Planned':batch.end<s.at?'Closed':'Active'}
}
export function retentionCurve(s:Scope) {
  return MILESTONES.map(n=>{const base=s.people.filter(p=>retention(p,n,s.at)!=='Not yet due');const milestones=MILESTONES.filter(m=>m<=n);const num=base.filter(p=>milestones.every(m=>kept(retention(p,m,s.at)))).length;return {name:n+' months',Retained:base.length?Math.round(1000*num/base.length)/10:null,num,den:base.length,milestone:n}})
}
export const reportMonth = AS_OF.slice(0,7)
export const latestStatus = (p:Participant, at:string) => Object.values(p.followups).filter(f=>f.date<=at).sort((a,b)=>b.date.localeCompare(a.date))[0]?.state || (p.joining?retention(p,3,at):status(p,at))
export const measureComparisons = (s:Scope, batch:Batch) => metrics('Overview',{...s,people:s.people.filter(p=>p.batch===batch.id),batches:[batch]})
export const journeyStats = (s:Scope) => {
  const rows=s.people.map(p=>journey(p,s.at))
  return Array.from({length:8},(_,i)=>rows.filter(p=>p[i]).length)
}
export {suitability}
