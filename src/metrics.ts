import {hasEnrollment} from './registration.ts'
import {droppedOutAt} from './training.ts'
import {AS_OF, CHECKS, MILESTONES, SUITABILITY, day, month, current} from './data.ts'
import type {Batch, Employer, Milestone, Participant, Phase, Store} from './data.ts'

export const PAGES = ['Overview','Mobilisation','Training','Assessment','Employment Readiness','Placement & Retention','Employers'] as const
export type Page = typeof PAGES[number]
export const FILTERS = {start:'',end:'',fy:'',centre:'',batch:'',project:'',mobiliser:'',district:'',gender:'',disability:'',source:'',status:'',education:'',assessmentType:'Endline'}
export type Filters = typeof FILTERS
export const FY = ['2026–27','2025–26','2024–25','2023–24']
export function fiscal(date: string) {
  const y = Number(date.slice(0,4)) - (date.slice(5,7) < '04' ? 1 : 0)
  return y+'–'+String(y+1).slice(-2)
}
export const happened = (date: string, at: string) => Boolean(date && date<=at)
export const enrolledAt=(person:Participant,at:string)=>hasEnrollment(person)&&happened(person.enrolled,at)
export const mean = (values: number[]) => values.length ? values.reduce((sum,x)=>sum+x,0)/values.length : null
export const days = (start: string, end: string) => Math.round((Date.parse(end)-Date.parse(start))/86400000)
export function assessments(p:Participant, phase:Phase, at:string) {return p.assessments.filter(a=>a.phase===phase && happened(a.date,at))}
export function improvement(p:Participant, at:string, domain?:string) {
  const a = assessments(p,'Baseline',at).at(-1), b = assessments(p,'Endline',at).at(-1)
  if(!a || !b) return null
  const keys = domain ? [domain] : Object.keys(a.scores).filter(key=>key in b.scores)
  return mean(keys.filter(key=>key in a.scores && key in b.scores).map(key=>b.scores[key]-a.scores[key]))
}
export function readiness(p:Participant, at:string) {
  return happened(p.trained,at) && CHECKS.slice(0,-1).every(check=>happened(p.checks[check]??'',at) ||
    (['Travel and accommodation needs','Accessibility or workplace support'].includes(check) && happened(p.checks['Approved accommodation or exception']??'',at)))
}
export const readinessDue = (p:Participant, at:string) => happened(p.trained,at)
export function retention(p:Participant, milestone:Milestone, at:string) {
  if(!happened(p.joining,at) || month(p.joining,milestone)>at) return 'Not yet due'
  const follow = p.followups[milestone]
  return follow && happened(follow.date,at) ? follow.state : 'Missing data'
}
export const kept = (status:string) => ['Same employer','Different employer'].includes(status)
export const suitability = (p:Participant) => SUITABILITY.every(s=>s in p.suitability) ? (SUITABILITY.every(s=>p.suitability[s])?'Suitable':'Needs review') : 'Missing data'
export const attendance = (p:Participant, at:string) => mean(p.attendance.filter(a=>a.date<=at).map(a=>a.present?100:0))
export const absence = (p:Participant, at:string) => p.attendance.filter(a=>a.date<=at).slice(-5).filter(a=>!a.present).length>=2
export function status(p:Participant, at=AS_OF) {
  if(MILESTONES.some(n=>retention(p,n,at)!=='Not yet due')) return 'Post-placement follow-up'
  if(happened(p.verified,at)) return 'Placed'
  if(happened(p.ready,at)) return 'Employment-ready'
  if(happened(p.trained,at) && assessments(p,'Endline',at).length) return 'Assessed'
  if(droppedOutAt(p,at)) return 'Dropped out'
  if(p.attendanceCompletion&&happened(p.attendanceCompletion,at)) return 'Training completed'
  if(enrolledAt(p,at) && p.attendance.some(a=>happened(a.date,at))) return 'Training'
  if(enrolledAt(p,at)) return 'Enrolled'
  if(happened(p.registered,at)) return 'Registered'
  return 'Mobilised'
}
export const unique = (people: Participant[]) => [...new Map(people.map(p=>[p.participantId || p.key,p])).values()]
export type Scope = Store & {at:string;start:string; constrained:boolean}
export function scoped(store:Store, f:Filters, at=AS_OF):Scope {
  const yearEnd=f.fy?(Number(f.fy.slice(0,4))+1)+'-03-31':at
  const limit = [f.end||at,yearEnd,at].sort()[0]
  const cohort = (date:string) => date<=limit && (!f.start || date>=f.start) && (!f.fy || fiscal(date)===f.fy)
  const people = unique(store.people.filter(p=>cohort(p.contacted) &&
    (!(f.centre||f.batch)||enrolledAt(p,limit)) && (!f.centre || p.centre===f.centre) && (!f.batch || p.batch===f.batch) && (!f.project || p.project===f.project) &&
    (!f.mobiliser || p.mobiliser===f.mobiliser) && (!f.gender || p.gender===f.gender) && (!f.district || p.district===f.district) && (!f.disability || p.disability===f.disability) &&
    (!f.source || p.source===f.source) && (!f.status || status(p,limit)===f.status) && (!f.education || p.education===f.education)))
  const demographic = Boolean(f.mobiliser || f.gender || f.district || f.disability || f.source || f.status || f.education)
  const batches = store.batches.filter(b=>(cohort(b.start)||people.some(p=>p.batch===b.id)) && (!f.centre || b.centre===f.centre) && (!f.batch || b.id===f.batch) && (!f.project || b.project===f.project) && (!demographic || people.some(p=>p.batch===b.id)))
  const constrained=Boolean(f.centre||f.batch||f.project||demographic)
  return {people,batches,employers:store.employers.filter(e=>!constrained || people.some(p=>p.employer===e.id)),placementAttempts:(store.placementAttempts??[]).filter(a=>people.some(p=>p.key===a.candidateKey)),threshold:store.threshold,at:limit,start:f.start || (f.fy?f.fy.slice(0,4)+'-04-01':''),constrained}
}

type Basis = {records?:Participant[]; batchRecords?:Batch[]; employerRecords?:Employer[]}
export type Metric = Basis & {unavailable?:boolean;name:string;value:number|null;den?:number;num?:number;unit?:string;detail:string;target?:string;quality?:string; milestone?:Milestone;eligibleRecords?:Participant[]}
type Pred = (p:Participant)=>boolean
export function metrics(page:Page,s:Scope):Metric[] {
  const {people,batches,employers,at,threshold}=s
  const all:Pred=()=>true
  const en:Pred=p=>enrolledAt(p,at)
  const tr:Pred=p=>happened(p.trained,at)
  const end:Pred=p=>tr(p) && assessments(p,'Endline',at).length>0
  const ready:Pred=p=>happened(p.ready,at)
  const match:Pred=p=>happened(p.match,at)
  const joined:Pred=p=>happened(p.joining,at)
  const verified:Pred=p=>happened(p.verified,at)
  const enrolled=people.filter(en), completed=people.filter(tr)
  const check=(c:typeof CHECKS[number]):Pred=>p=>tr(p)&&happened(p.checks[c]??'',at)
  const count=(name:string,pred:Pred,detail:string,target?:string):Metric=>{const records=people.filter(pred);return {name,value:records.length,detail,target,records}}
  const ratio=(name:string,numFilter:Pred,denFilter:Pred,detail:string,target?:string,quality?:string):Metric=>{
    const base=people.filter(denFilter), records=base.filter(numFilter)
    return {name,value:base.length?100*records.length/base.length:null,num:records.length,den:base.length,unit:'%',detail,target,quality,records}
  }
  const volume=(name:string,value:number,detail:string,basis:Basis,unit?:string):Metric=>({name,value,detail,unit,...basis})
  const batchDen=batches.reduce((sum,batch)=>sum+batch.seats,0)
  const batchRatio=(name:string,pred:Pred,detail:string):Metric=>{const records=people.filter(pred);return {name,value:batchDen?100*records.length/batchDen:null,num:records.length,den:batchDen,unit:'%',detail,records}}
  const duration=people.filter(p=>tr(p)&&verified(p)).sort((a,b)=>days(a.trained,a.joining)-days(b.trained,b.joining))
  const mid=Math.floor(duration.length/2)
  const retain=(n:Milestone):Metric => ({...ratio(n+'-month retention',p=>kept(retention(p,n,at)),p=>retention(p,n,at)!=='Not yet due','Verified employed at '+n+' months / all candidates who joined and are due, including unreachable and unverified cases.',undefined, people.some(p=>['Missing data','Unverified','Unreachable'].includes(retention(p,n,at)))?'Partially verified':undefined),milestone:n,eligibleRecords:people.filter(p=>retention(p,n,at)!=='Not yet due')})
  const complete=ratio('Training completion rate',tr,en,'Unique training completers / unique registered candidates. Active candidates remain in the denominator.')
  const coverage=(phase:Phase, eligible:Pred)=>ratio(phase+' coverage',p=>assessments(p,phase,at).length>0,eligible,'Candidates with a valid '+phase.toLowerCase()+' assessment / candidates in the selected cohort.','100%')
  const placement=ratio('Verified job-joining rate',verified,tr,'Verified job joinings / training completers due for placement support. Offers and selections are excluded.','Target pending baseline',people.some(p=>joined(p)&&!verified(p))?'Partially verified':undefined)
  const atMonth=at.slice(0,7)
  const activeEmployers=employers.filter(e=>e.active)
  const employerMonths=Array.from({length:33},(_,i)=>month('2024-03-01',i).slice(0,7)).filter(m=>m<=atMonth && m>=(s.start||at).slice(0,7))
  const employerMonthCount=activeEmployers.length*employerMonths.length
  const engaged=(e:Employer,m:string)=>e.engagements.some(x=>x.date.slice(0,7)===m && x.date<=at)
  const engagedMonths=activeEmployers.reduce((sum,e)=>sum+employerMonths.filter(m=>engaged(e,m)).length,0)
  const open=(e:Employer)=>e.vacancies.filter(v=>current(v,at))
  const employersWith=(fn:(e:Employer)=>boolean)=>employers.filter(fn)
  const sessionTotal=batches.flatMap(b=>b.sessions)
  const sessionDone=sessionTotal.filter(x=>x.status==='Completed'&&x.date<=at)
  const scored=people.filter(p=>improvement(p,at)!==null)
  const activeBatches=batches.filter(b=>b.start<=at && b.end>=at)
  const midEligible:Pred=p=>en(p)&&day(p.enrolled,21)<=at&&(!happened(p.dropout,at)||p.dropout>=day(p.enrolled,21)||happened(p.reentry,at))
  switch(page){
    case 'Overview': return [
      count('Candidates mobilised',all,'Unique candidates with a recorded outreach contact.'),ratio('Registered → enrolled',en,p=>happened(p.registered,at),'Enrolled candidates / candidates with completed registration. This combines registration and enrollment while keeping both counts visible.'),complete,
      ratio('Assessment completion rate',end,tr,'Training completers with a valid endline / training completers eligible for endline.','100%'),count('Employment-ready candidates',ready,'Candidates who passed the readiness gate and received trainer sign-off.'),placement,retain(12)]
    case 'Mobilisation':return [
      count('Target candidates assigned',all,'Unique candidates assigned to one of the five mobilisers.'),
      count('Contact responses recorded',p=>Boolean(p.contactOutcome)||p.response!=='Pending','Candidates with a saved telecalling response.'),
      count('Ready for registration',p=>happened(p.registered,at)||(p.response==='Interested'&&p.eligibility==='Eligible'&&happened(p.checks['Documents verified']??'',at)),'Interested, eligible candidates with verified documents, plus every candidate who subsequently registered.'),
      count('Registered candidates',p=>happened(p.registered,at),'Candidates with a completed registration form.'),
      count('Documents verified',p=>happened(p.checks['Documents verified']??'',at),'Candidate records with dated document verification.'),
      ratio('Registration conversion',en,all,'Registered candidates / candidates assigned to mobilisers.'),
      count('Follow-ups due',p=>p.outcome==='Pending'&&happened(p.nextContact,at),'Candidates with an outstanding follow-up on or before the reporting date.'),
      count('Records needing review',p=>p.quality!=='Verified'||p.duplicate,'Partially verified, missing, or possible duplicate candidate records.')]
    case 'Training':return [volume('Active batches',activeBatches.length,'Batches underway at the reporting cutoff.',{batchRecords:activeBatches}),count('Candidates enrolled',en,'Unique candidates allocated to a centre and batch.'),complete,{name:'Average attendance',value:mean(enrolled.flatMap(p=>p.attendance.filter(a=>a.date<=at).map(a=>a.present?100:0))),num:enrolled.flatMap(p=>p.attendance.filter(a=>a.date<=at&&a.present)).length,den:enrolled.flatMap(p=>p.attendance.filter(a=>a.date<=at)).length,unit:'%',detail:'Average attendance across logged training days.',records:enrolled.filter(p=>attendance(p,at)!==null)}]
    case 'Assessment': return [coverage('Baseline',en),coverage('Endline',tr),ratio('Paired assessments',p=>improvement(p,at)!==null,tr,'Training completers with both baseline and endline module scores / training completers.','100%'),ratio('Meeting improvement threshold',p=>(improvement(p,at)??-100)>=threshold,p=>improvement(p,at)!==null,'Candidates improving ≥ '+threshold+' points / candidates with paired baseline and endline scores.',undefined,'Definition pending')]
    case 'Employment Readiness':return [ratio('Profiles completed',check('Individual profile'),tr,'Training completers with a recorded profile / candidates due for placement support.'),ratio('Documents verified',check('Documents verified'),tr,'Training completers with verified documents / candidates due for placement support.'),ratio('Current resumes completed',check('Current resume'),tr,'Training completers with a current resume / candidates due for placement support.'),ratio('Fully placement-ready',ready,tr,'Candidates meeting every readiness requirement / candidates due for placement support.'),count('Interview-ready candidates',check('Interview preparation'),'Training completers with preparation marked complete.'),count('Mapped to a vacancy',match,'Candidates with a recorded vacancy mapping.'),count('Waiting without a match',p=>ready(p)&&!match(p),'Employment-ready candidates without a vacancy mapping.')]
    case 'Placement & Retention':return [batchRatio('Attended an interview',p=>happened(p.interview,at)&&Boolean(p.interviewResult)&&p.interviewResult!=='Scheduled'&&p.interviewResult!=='No-show','Candidates attending at least one interview / selected batch size.'),batchRatio('Received an offer',p=>happened(p.offer,at),'Candidates receiving at least one offer / selected batch size.'),batchRatio('Joined employment',joined,'Candidates with a recorded employment start / selected batch size.'),batchRatio('Retained in employment',p=>kept(retention(p,3,at)),'Candidates retained at the first eligible milestone / selected batch size. Not-yet-due candidates remain separate.'),placement,{name:'Median days to joining',value:duration.length?(days(duration[mid].trained,duration[mid].joining)+days(duration[Math.floor((duration.length-1)/2)].trained,duration[Math.floor((duration.length-1)/2)].joining))/2:null,unit:' days',detail:'Median calendar days from training completion to verified joining.',records:duration},ratio('Suitable placement rate',p=>suitability(p)==='Suitable',p=>joined(p)&&suitability(p)!=='Missing data','Placements meeting all mandatory suitability criteria / joined placements assessed.'),...MILESTONES.map(retain)]
    case 'Employers':{const recent=employersWith(e=>engaged(e,atMonth)),repeat=employersWith(e=>people.filter(p=>p.employer===e.id&&verified(p)).length>1);return [volume('Total employers',employers.length,'Employer records associated with the selected scope.',{employerRecords:employers}),volume('Active employers',activeEmployers.length,'Employers marked active, including manual overrides.',{employerRecords:activeEmployers}),{name:'Recently engaged employers',value:activeEmployers.length?100*recent.length/activeEmployers.length:null,num:recent.length,den:activeEmployers.length,unit:'%',detail:'Active employers with engagement in the configured recent window / active employers. Exact window remains pending.',employerRecords:recent},{name:'Repeat hiring employer rate',value:employers.length?100*repeat.length/employers.length:null,num:repeat.length,den:employers.length,unit:'%',detail:'Employers with more than one verified joining / all employers.',employerRecords:repeat},volume('Current vacancies',employers.flatMap(open).reduce((n,v)=>n+v.seats,0),'Open positions in current, unexpired vacancies.',{employerRecords:employersWith(e=>open(e).length>0)}),count('Interviews scheduled',p=>Boolean(p.interview),'Candidates with a scheduled or completed interview.'),count('Verified job joinings',verified,'Unique candidates with verified employment starts.')]}
  }
}
export const STAGES = ['Mobilised','Registered','Enrolled','Training','Assessed','Employment-ready','Placed','Post-placement follow-up']
export function journey(p:Participant,at:string) {
  return [true,happened(p.registered,at),enrolledAt(p,at),happened(p.trained,at),happened(p.trained,at)&&assessments(p,'Endline',at).length>0,happened(p.ready,at),happened(p.verified,at),MILESTONES.some(n=>retention(p,n,at)!=='Not yet due')]
}
export function comparison(store:Store,f:Filters){
  if(f.start || f.end || f.fy) {
    if(f.fy && !f.start && !f.end){
      const y=Number(f.fy.slice(0,4)); const prior=String(y-1)+'–'+String(y).slice(-2)
      const end=AS_OF<=(y+1)+'-03-31'?month(AS_OF,-12):y+'-03-31'
      return scoped(store,{...f,fy:prior,end},end)
    }
    const start=f.start||f.end?.slice(0,7)+'-01'
    const end=f.end||AS_OF
    if(start>end)return scoped(store,{...f},month(AS_OF,-1))
    const previousEnd=day(start,-1)
    const targetMonthEnd=day(month(start.slice(0,7)+'-01',1),-1)
    if(start.endsWith('-01')&&end===targetMonthEnd){
      return scoped(store,{...f,fy:'',start:month(start,-1),end:previousEnd},previousEnd)
    }
    const span=days(start,end)+1
    return scoped(store,{...f,fy:'',start:day(start,-span),end:day(start,-1)},day(start,-1))
  }
  return scoped(store,f,month(AS_OF,-1))
}
