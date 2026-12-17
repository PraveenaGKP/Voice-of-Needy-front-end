import {FieldError,checkMobilisationDate,checkRegistrationCandidate,indiaDate,noReadyCandidates,readyForRegistration,todayBoundary,validCalendarDate} from './mobilisation-rules.ts'
import {candidateAliases,candidateNumber,hasEnrollment,mobilisationId,nextCandidateId,nextRegistrationId,waitingForEnrollment} from './registration.ts'
import {localToday} from './training.ts'
import {AS_OF, CENTRES, CHECKS, CONTACT_OUTCOMES, DISABILITIES, DISTRICTS, DOMAINS, DROPOUT, EDUCATION, FOLLOW_STATES, GENDERS, JOBS, MILESTONES, MOBILISERS, MODULES, NONJOIN, PROJECTS, SOURCES, SUITABILITY, current, day, event, id, month, newPerson, sessionsForBatch} from './data.ts'
import type {Batch, Check, Employer, Milestone, Participant, Phase, PlacementAttempt, PlacementOutcome, Session, Store} from './data.ts'
import {happened, readiness} from './metrics.ts'
import type {Page, Scope} from './metrics.ts'

type Option = string | {value:string;label:string}
type Fields = Record<string,string>
export type FormField = {key:string; label:string; type?:'date'|'number'|'textarea'|'file'|'resume'; options?:readonly Option[]; optional?:boolean; value?:string; min?:string|number;max?:string|number;hint?:string;section?:string;readOnly?:boolean;placeholder?:string}
export type Action = {title:string; target?:'person'|'batch'|'employer'; saveLabel?:string; fields:(s:Store,scope:Scope,values:Fields)=>FormField[]; apply:(s:Store,values:Fields)=>Store}
const selection=(key:string,label:string,options:readonly Option[],optional=false):FormField=>({key,label,options,optional})
const entry=(key:string,label:string,optional=false,value?:string):FormField=>({key,label,optional,value})
const date=(key='date',label='Date',value=AS_OF,optional=false):FormField=>({key,label,type:'date',value,optional})
const number=(key:string,label:string,min:number,max:number,value?:string):FormField=>({key,label,type:'number',min,max,value})
const note=(label='Notes',optional=true):FormField=>({key:'note',label,type:'textarea',optional})
const batchOptions=(s:Store,centre?:string)=>s.batches.filter(batch=>!centre||batch.centre===centre).reverse().map(b=>({value:b.id,label:b.id+' · '+b.centre}))
const peopleOptions=(s:Scope,number=(p:Participant)=>candidateNumber(p)||p.registration?.registrationId||mobilisationId(p))=>s.people.slice().reverse().map(p=>({value:p.key,label:[p.name||'Demo candidate',number(p)].filter(Boolean).join(' · ')}))
const mobilisedPerson=(number:string,date:string)=>({...newPerson('',date),mobilisationId:number})
export const hasPlacement=(s:Store,p:Participant)=>s.placementAttempts.some(attempt=>attempt.candidateKey===p.key)
export function followupStart(s:Store,p:Participant){
  return p.joining||s.placementAttempts.filter(attempt=>attempt.candidateKey===p.key).map(attempt=>attempt.date).sort().at(-1)||''
}
const employerOptions=(s:Scope)=>s.employers.map(e=>({value:e.id,label:e.name}))
const fail=(message:string):never=>{throw new Error(message)}
const mutatePerson=(s:Store,v:Fields,f:(p:Participant)=>Participant):Store=>({...s,people:s.people.map(p=>p.key===v.record?f(p):p)})
const mutateBatch=(s:Store,v:Fields,f:(b:Batch)=>Batch):Store=>({...s,batches:s.batches.map(b=>b.id===v.record?f(b):b)})
const mutateEmployer=(s:Store,v:Fields,f:(e:Employer)=>Employer):Store=>({...s,employers:s.employers.map(e=>e.id===v.record?f(e):e)})
const person=(title:string,fields:Action['fields'],f:(p:Participant,v:Fields,s:Store)=>Partial<Participant>,log=true):Action=>({title,target:'person',fields,apply:(s,v)=>mutatePerson(s,v,p=>({...p,...(log?{events:[...p.events,event(title,v.date||AS_OF,v.note)]}:{}),...f(p,v,s)}))})
const batch=(title:string,fields:Action['fields'],f:(b:Batch,v:Fields,s:Store)=>Partial<Batch>):Action=>({title,target:'batch',fields,apply:(s,v)=>mutateBatch(s,v,b=>({...b,events:[...b.events,event(title,v.date||AS_OF,v.note)],...f(b,v,s)}))})
const employer=(title:string,fields:Action['fields'],f:(e:Employer,v:Fields,s:Store)=>Partial<Employer>):Action=>({title,target:'employer',fields,apply:(s,v)=>mutateEmployer(s,v,e=>({...e,events:[...e.events,event(title,v.date||AS_OF,v.note)],...f(e,v,s)}))})
const fieldList=(...fields:FormField[])=>()=>fields
const requireDate=(date:string,min:string,label:string)=>{
  if(date>AS_OF || (min && date<min))fail(label+' must fall between the preceding step and the demo reporting cutoff.')
}
const verify=person('Verify documents',fieldList(date(),note('Evidence reviewed',false)),(p,v)=>{requireDate(v.date,p.contacted,'Verification date');return {quality:'Verified',checks:{...p.checks,'Documents verified':v.date}}})
const profile=person('Create candidate profile',fieldList(
  {...selection('education','Education',EDUCATION),section:'Personal and education'},selection('district','District',DISTRICTS),
  {...selection('role','Preferred role',JOBS),section:'Livelihood preferences'},selection('location','Preferred work location',DISTRICTS),selection('relocation','Relocation willingness',['Yes','No','With support']),
  {...entry('strengths','Skills and strengths'),section:'Trainer observation'},entry('communication','Communication observation'),entry('workplace','Workplace readiness observation'),
  {...entry('travel','Travel or accommodation needs'),section:'Support requirements'},entry('access','Accessibility or workplace support'),
  date(),note('Additional profile observations')
), (p,v)=>({education:v.education,district:v.district,preferences:{role:v.role,location:v.location,relocation:v.relocation,travel:v.travel,access:v.access},checks:{...p.checks,'Individual profile':v.date},events:[...p.events,event('Candidate profile created in IDS',v.date,'Instrument preview · final 62-question form pending')] }))
const map=person('Map candidate to vacancy',(s,_scope,v)=>[
  selection('employer','Employer',s.employers.filter(e=>e.active&&e.vacancies.some(x=>current(x))).map(e=>({value:e.id,label:e.name}))),
  selection('vacancy','Current vacancy',s.employers.find(e=>e.id===v.employer)?.vacancies.filter(x=>current(x)).map(x=>({value:x.id,label:x.role+' · '+x.location}))??[]),
  date(),selection('fit','Skills, preference, location and access reviewed',['Confirmed suitable']),note('Matching rationale',false)
],(p,v,s)=>{
  if(!hasEnrollment(p))fail('Enroll the candidate before recording this update.')
  if(!happened(p.ready,v.date)||!readiness(p,v.date))fail('Complete and sign off the readiness checklist before mapping.')
  if(p.joining)fail('Record an employment follow-up for a candidate who has already joined.')
  const vacancy=s.employers.find(e=>e.id===v.employer&&e.active)?.vacancies.find(x=>x.id===v.vacancy&&current(x))
  if(!vacancy) return fail('Choose a current, open vacancy.')
  requireDate(v.date,p.ready,'Mapping date')
  return {employer:v.employer,vacancy:v.vacancy,role:vacancy.role,match:v.date}
})
const schedule=person('Schedule outreach follow-up',fieldList(date('next','Next follow-up',day(AS_OF,3)),note()),(_p,v)=>({nextContact:v.next}))
const assign=person('Enroll candidate',(s,_scope,v)=>[
  selection('centre','Centre',CENTRES),
  {...selection('batch','Batch',v.centre?batchOptions(s,v.centre):[]),placeholder:v.centre?'No eligible options':'Select a centre first'},
  date('date','Enrollment date'),note('Enrollment note'),
],(p,v,s)=>{
  if(!p.registered||!p.registration?.registrationId)fail('Register the candidate before enrollment.')
  if(!waitingForEnrollment(p))fail('This candidate has already been allotted or enrolled.')
  const b=s.batches.find(b=>b.id===v.batch&&b.centre===v.centre)??fail('Choose a batch in the selected centre.')
  if(!isDate(v.date))fail('Choose a valid enrolment date.')
  requireDate(v.date,p.registered,'Enrollment date')
  return {candidateId:nextCandidateId(s.people,b,v.date),centre:b.centre,project:b.project,batch:b.id,outcome:'Enrolled',enrolled:v.date,eligibility:'Eligible',nonjoin:''}
})
function parseCsv(text:string) {
  const rows:string[][]=[]; let row:string[]=[];let cell='';let quoted=false
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){cell+='"';i++}
      else quoted=!quoted
    }else if(c===','&&!quoted){row.push(cell.trim());cell=''}
    else if(c==='\n'&&!quoted){row.push(cell.trim());rows.push(row);row=[];cell=''}
    else cell+=c
  }
  if(quoted)fail('Close the quoted CSV field and try again.')
  if(cell||row.length){row.push(cell.trim());rows.push(row)}
  return rows.filter(r=>r.some(Boolean))
}
function importRows(text:string,...headers:readonly string[][]){
  const [head,...rows]=parseCsv(text.replace(/^\uFEFF/, ''))
  if(!head || !headers.some(columns=>columns.join(',')===head.join(',')) || !rows.length || rows.length>500) fail('Use the listed CSV headers in order and include 1–500 fictional rows.')
  if(rows.some(r=>r.length!==head.length))fail('Every row must have the same number of columns as the header.')
  return rows
}
const isDate=(s:string)=>validCalendarDate(s)&&s<=AS_OF
const outreachHeader=['candidate_name','phone','assigned_date','education']
const previousOutreachHeader=['candidate_id',...outreachHeader]
const legacyOutreachHeader=[...previousOutreachHeader,'registration_id']
export const MOBILISATION_CSV_HEADER=['mobilisation_id',...outreachHeader]
const candidateIdKey=(value:string)=>value.trim().toUpperCase()
const assessmentHeader=['candidate_id','phase','date',...DOMAINS.map(x=>x.toLowerCase().replaceAll(' ','_'))]
const csv=(header:string[]):FormField=>({key:'csv',label:'Fictional CSV · '+header.join(', '),type:'file'})
const phases=['Baseline','Endline'] as const
function withAssessment(p:Participant,phase:Phase,date:string,scores:Record<string,number>):Participant{
  if(!hasEnrollment(p) || (phase==='Endline'&&!p.trained))fail('Confirm enrolment before assessment and training completion before endline.')
  requireDate(date,phase==='Endline'?p.trained:p.enrolled,'Assessment date')
  const prior=p.assessments.find(a=>a.phase===phase&&(phase!=='Weekly'||a.date===date))
  return {...p,assessments:[...p.assessments.filter(a=>a.id!==prior?.id),{id:prior?.id||id('AS'),phase,date,scores}].sort((a,b)=>a.date.localeCompare(b.date)),missingAssessment:phase==='Endline'?'':p.missingAssessment}
}
const registerCandidate=person('Register candidate',(s,_scope,v)=>{
  const candidate=s.people.find(p=>p.key===v.record)
  const section=(name:string,field:FormField):FormField=>({...field,section:name})
  const today=indiaDate()
  const providedDate=candidate?.registered||today
  const fields:FormField[]=[
    {...entry('registrationId','Registration ID',true,candidate?.registration?.registrationId),readOnly:true,placeholder:'Assigned on save'},
    {...date('date','Registration date',providedDate),min:candidate?.contacted&&(!candidate.registered||candidate.registered>=candidate.contacted)?candidate.contacted:undefined,max:today,hint:'Choose the assigned date or later, up to today.'},
    entry('name','Full name',false,candidate?.name),{...date('dob','Date of birth',''),max:today,hint:'Choose today or an earlier date.'},selection('gender','Gender',GENDERS),selection('disability','Type of disability',DISABILITIES),number('disabilityPercentage','Disability percentage',0,100),entry('udid','UDID number',true),entry('aadhaarLast4','Aadhaar last 4 digits',true),selection('education','Education',EDUCATION),
    section('Contact and guardian',entry('phone','Contact number',false,candidate?.phone)),entry('email','Email address',true),selection('district','District',DISTRICTS),entry('address','Permanent address'),entry('guardianName','Guardian / parent name'),entry('guardianContact','Guardian contact number'),entry('alternateContact','Alternate guardian number',true),entry('emergencyContact','Emergency contact person and number'),
    section('Medical and support',entry('medications','Medications',true)),entry('allergies','Allergies',true),selection('residenceRequired','Residential facility required',['Yes','No']),entry('accommodationNeeds','Accommodation or support requirements',true),
    section('Programme registration',selection('rulesAcknowledged','Rules explained and acknowledged',['Yes'])),selection('mediaConsent','Photo / video / testimonial consent',['Yes','No']),selection('declaration','Information declaration accepted',['Yes']),selection('managerApproval','Programme manager approval',['Approved','Pending'])
  ]
  const registration=candidate?.registration
  const previous=registration?{...registration,dob:registration.dateOfBirth,declaration:'Yes',gender:candidate?.gender,disability:candidate?.disability,education:candidate?.education,district:candidate?.district}:undefined
  return fields.map(field=>(field.value!==undefined&&field.key!=='dob')||!previous?field:{...field,value:previous[field.key as keyof typeof previous]})
},(p,v,s)=>{
  if(!p.registered)checkRegistrationCandidate(p)
  if(v.rulesAcknowledged!=='Yes')throw new FieldError('rulesAcknowledged','Confirm that the rules were explained and acknowledged by selecting Yes.')
  if(v.declaration!=='Yes')throw new FieldError('declaration','Accept the information declaration by selecting Yes.')
  if(!/^\d{4}$/.test(v.aadhaarLast4)&&v.aadhaarLast4)throw new FieldError('aadhaarLast4','Enter exactly the last four Aadhaar digits, or leave this field blank.')
  if(!v.name?.trim())throw new FieldError('name','Enter the candidate’s full name.')
  if(v.date!==p.registered)checkMobilisationDate('date','Registration date',v.date,{min:{date:p.contacted,label:'Assigned date'},max:todayBoundary()})
  if(v.dob&&v.dob!==p.registration?.dateOfBirth)checkMobilisationDate('dob','Date of birth',v.dob,{max:todayBoundary()})
  const registrationId=p.registration?.registrationId||nextRegistrationId(s.people,v.name,v.date)
  return {...(p.registered?{}:{centre:'',batch:'',project:'',candidateId:'',enrolled:''}),name:v.name,phone:v.phone,gender:v.gender,disability:v.disability,education:v.education,district:v.district,eligibility:'Eligible',outcome:p.enrolled?p.outcome:'Registered',registered:v.date,participantId:p.participantId||id('P'),registration:{registrationId,date:v.date,dateOfBirth:v.dob,disabilityPercentage:v.disabilityPercentage,udid:v.udid,aadhaarLast4:v.aadhaarLast4,email:v.email,address:v.address,guardianName:v.guardianName,guardianContact:v.guardianContact,alternateContact:v.alternateContact,emergencyContact:v.emergencyContact,medications:v.medications,allergies:v.allergies,residenceRequired:v.residenceRequired,accommodationNeeds:v.accommodationNeeds,mediaConsent:v.mediaConsent,rulesAcknowledged:v.rulesAcknowledged,managerApproval:v.managerApproval}}
})
const assess=person('Record assessment',fieldList(selection('phase','Assessment phase',phases),date(),...DOMAINS.map(d=>number(d,d,0,100))), (p,v)=>{
  const phase=phases.find(phase=>phase===v.phase)??fail('Choose an assessment phase.')
  return withAssessment(p,phase,v.date,Object.fromEntries(DOMAINS.map(d=>[d,Number(v[d])])))
})
const updateChecks=person('Update readiness checklist',fieldList(selection('check','Checklist item',CHECKS.slice(0,-1)),selection('checked','Completion status',['Complete','Missing']),date(),note('Details or evidence')), (p,v)=>{
  const check=CHECKS.find((c):c is Check=>c===v.check)
  if(!check)return fail('Select a readiness item.')
  requireDate(v.date,p.contacted,'Checklist date')
  const checks={...p.checks}
  if(v.checked==='Complete') checks[check]=v.date
  else delete checks[check]
  return {...p,checks,ready:readiness({...p,checks},AS_OF)?p.ready:''}
})
const trainerReadiness=person('Update candidate readiness',(s,scope,v)=>{
  const candidate=s.people.find(p=>p.key===v.record)
  const completed=(check:Check)=>candidate?.checks[check]?'Complete':'Incomplete'
  return [
    {...selection('profileStatus','Candidate profile',['Complete','Incomplete']),section:'Employment readiness stages',value:completed('Individual profile')},
    {...selection('documentsStatus','Documents',['Complete','Incomplete']),value:completed('Documents verified')},
    {...selection('resumeStatus','Resume',['Complete','Incomplete']),value:completed('Current resume')},
    {...selection('interviewStatus','Interview preparation',['Complete','Incomplete']),value:completed('Interview preparation')},
    {...selection('role','Preferred role',JOBS),section:'Role preferences',value:candidate?.preferences?.role},
    {...selection('district','Preferred location',DISTRICTS),value:candidate?.preferences?.location},
    {...selection('relocation','Relocation willingness',['Yes','No','With support']),value:candidate?.preferences?.relocation},
    {...entry('travel','Travel or accommodation needs',false,candidate?.preferences?.travel),value:candidate?.preferences?.travel},
    {...entry('access','Accessibility or workplace support',false,candidate?.preferences?.access),value:candidate?.preferences?.access},
    {...selection('readinessDecision','Overall readiness',['Save progress','Mark placement-ready']),section:'Overall readiness',value:happened(candidate?.ready??'',scope.at)?'Mark placement-ready':'Save progress'},
    date('date','Date',scope.at),note('Trainer observations')
  ]
},(p,v)=>{
  if(!hasEnrollment(p))fail('Enroll the candidate before recording this update.')
  if(v.batch&&p.batch!==v.batch)fail('Choose a candidate from the selected batch.')
  if(v.date>localToday()||p.trained&&v.date<p.trained)fail('Choose a readiness date on or after training completion and on or before today.')
  const checks={...p.checks}
  const stageChecks:[[string,Check],[string,Check],[string,Check],[string,Check]]=[['profileStatus','Individual profile'],['documentsStatus','Documents verified'],['resumeStatus','Current resume'],['interviewStatus','Interview preparation']]
  for(const [field,check] of stageChecks){if(v[field]==='Complete')checks[check]=v.date;else delete checks[check]}
  for(const check of ['Job preference','Preferred location','Relocation willingness','Travel and accommodation needs','Accessibility or workplace support'] as Check[])checks[check]=v.date
  if(v.readinessDecision==='Mark placement-ready')checks['Trainer sign-off']=v.date
  const next={...p,checks,preferences:{role:v.role,location:v.district,relocation:v.relocation,travel:v.travel,access:v.access}}
  if(v.readinessDecision==='Mark placement-ready'&&!readiness(next,v.date))fail('Complete every readiness stage before marking the candidate placement-ready.')
  return {checks,preferences:next.preferences,ready:v.readinessDecision==='Mark placement-ready'?v.date:(readiness(next,v.date)?p.ready:'')}
})
const placementFollow=person('Add Follow-up Record',fieldList(selection('milestone','Follow-up milestone',MILESTONES.map(String)),selection('state','Employment status',FOLLOW_STATES),selection('sameEmployer','With the same employer?',['Yes','No','Not applicable']),number('currentIncome','Current monthly income (₹)',0,1000000,'0'),entry('reasonLeaving','Reason for leaving (if applicable)',true),entry('nextStep','Next step',true),date('date','Follow-up date'),note('Verification evidence')), (p,v,s)=>{
  const milestone=MILESTONES.find(n=>String(n)===v.milestone)??fail('Choose a retention milestone.')
  const state=FOLLOW_STATES.find(s=>s===v.state)??fail('Choose an employment status.')
  if(!hasEnrollment(p)||!hasPlacement(s,p))return fail('Choose an enrolled candidate with a placement record.')
  const start=followupStart(s,p)
  requireDate(v.date,month(start,milestone),'Follow-up date')
  if((state==='Same employer'||state==='Different employer')&&!v.note)fail('Enter verification evidence for an employed outcome.')
  if(state==='Exited'&&!v.note)fail('Record the exit reason.')
  const followups={...p.followups,[milestone]:{id:p.followups[milestone]?.id||id('F'),date:v.date,state,note:v.note,sameEmployer:v.sameEmployer,currentIncome:Number(v.currentIncome)||undefined,reasonLeaving:v.reasonLeaving,nextStep:v.nextStep}}
  const next=MILESTONES.find(n=>!followups[n]||['Missing data','Unverified','Unreachable'].includes(followups[n]?.state??''))
  return {followups,nextFollow:next?month(start,next):''}
})
export const ACTIONS:Record<Page,Action[]>={
  Overview:[],
  Mobilisation:[
    {title:'Upload target list',fields:fieldList(selection('mobiliser','Assign all rows to mobiliser',MOBILISERS),csv(MOBILISATION_CSV_HEADER)),apply:(s,v)=>{
      const existing=new Set(s.people.map(person=>candidateIdKey(mobilisationId(person))))
      const incoming:Participant[]=[]
      let rows:string[][]
      try{rows=importRows(v.csv,MOBILISATION_CSV_HEADER,previousOutreachHeader,legacyOutreachHeader,outreachHeader)}
      catch(error){throw new FieldError('csv',error instanceof Error?error.message:'Unable to read file.')}
      const today=todayBoundary()
      for(const [index,row] of rows.entries()){
        const rowNumber=index+2
        const [candidateId='',name,phone,date,education,registrationId]=row.length===outreachHeader.length?['',...row]:row
        if(registrationId)throw new FieldError('csv','Row {row} contains a Registration ID. Clear it and import again.',{row:rowNumber})
        if(candidateId&&/^\d{4}-(?:[A-Z]{3}-\d{4}|(?:BLN|HES|MYS|HUB)-.+-\d{3})$/i.test(candidateId))throw new FieldError('csv','Row {row} uses {value} as a Mobilisation ID. Enter a Mobilisation ID or leave it blank.',{row:rowNumber,value:candidateId})
        const key=candidateIdKey(candidateId)
        if(key&&existing.has(key))continue
        try{checkMobilisationDate('csv','Assigned date',date,{max:today})}
        catch(error){
          if(!(error instanceof FieldError))throw error
          throw new FieldError('csv','Row {row}: '+error.message,{...error.values,row:rowNumber},error.dates)
        }
        if(!name)throw new FieldError('csv','Row {row} has no candidate name. Enter a name and import again.',{row:rowNumber})
        if(!/^\+?[0-9 ()-]{8,15}$/.test(phone))throw new FieldError('csv','Row {row} has an invalid phone number ({value}). Enter 8 to 15 phone characters.',{row:rowNumber,value:phone})
        if(!EDUCATION.includes(education))throw new FieldError('csv','Row {row} has an invalid education category ({value}). Use a category listed in the template.',{row:rowNumber,value:education})
        const assignedId=candidateId||id('C')
        existing.add(candidateIdKey(assignedId))
        incoming.push({...mobilisedPerson(assignedId,date),name,phone,source:'Telecalling',education,mobiliser:v.mobiliser,events:[event('Target list uploaded',date,'Assigned to '+v.mobiliser)]})
      }
      if(!incoming.length)throw new FieldError('csv','All Mobilisation IDs in this file already exist. Remove those rows or use the existing candidate records.')
      return {...s,people:[...s.people,...incoming]}
    }},
    {title:'Add candidate',fields:fieldList(entry('name','Candidate name'),entry('phone','Phone number'),selection('mobiliser','Mobiliser',MOBILISERS),{...date('date','Assigned date',indiaDate()),max:indiaDate(),hint:'Choose today or an earlier date.'},selection('education','Education',EDUCATION)),apply:(s,v)=>{
      if(!/^\+?[0-9 ()-]{8,15}$/.test(v.phone))throw new FieldError('phone','Phone number ({value}) is invalid. Enter 8 to 15 phone characters, with an optional leading +.',{value:v.phone})
      const candidate={...mobilisedPerson(id('C'),v.date),name:v.name,phone:v.phone,source:'Telecalling',education:v.education,mobiliser:v.mobiliser,events:[event('Candidate added',v.date,'Assigned to '+v.mobiliser)]}
      return {...s,people:[...s.people,candidate]}
    }},
    person('Record contact response',fieldList(selection('contactOutcome','Candidate response',CONTACT_OUTCOMES),date(),date('next','Next follow-up date',day(AS_OF,3),true),note('Call notes')), (p,v)=>{
      const interested=v.contactOutcome.startsWith('Interested')||v.contactOutcome==='Waiting list'
      const declined=['Not interested','Already contacted','Working / unavailable'].includes(v.contactOutcome)
      const ineligible=v.contactOutcome.startsWith('Ineligible')
      const response=interested?'Interested':declined||ineligible?'Declined':'Unreachable'
      const eligibility=ineligible?'Ineligible':interested?'Eligible':p.eligibility
      checkMobilisationDate('date','Contact date',v.date,{min:{date:p.contacted,label:'Assigned date'},max:todayBoundary()})
      return {contactOutcome:v.contactOutcome,response,eligibility,outcome:declined||ineligible?'Did not join':'Pending',nonjoin:ineligible?v.contactOutcome:declined?v.contactOutcome:'',nextContact:v.next||''}
    }),
    verify,registerCandidate,schedule,
    person('Mark possible duplicate',fieldList(selection('flag','Duplicate review status',['Possible duplicate','Review cleared']),note('Reason',false)),(_p,v)=>({duplicate:v.flag==='Possible duplicate'}))
  ],
  Training:[
    {title:'Create batch',fields:fieldList(selection('centre','Centre',CENTRES),selection('project','Project',PROJECTS),date('start','Start date'),date('end','Planned end date',day(AS_OF,44)),number('seats','Batch size',1,200,'25')),apply:(s,v)=>{
      if(v.end<v.start)fail('The planned end date must be on or after the start date.')
      const batchId=id('BT')
      const sessions=sessionsForBatch(batchId,v.start)
      return {...s,batches:[...s.batches,{id:batchId,centre:v.centre,project:v.project,start:v.start,end:v.end,seats:Number(v.seats),sessions,events:[event('Batch created')]}]}
    }},
    assign,
    batch('Add or update session plan',(s,_scope,v)=>{
      const b=s.batches.find(b=>b.id===v.record)
      return [selection('session','Existing session (optional)',b?.sessions.map(x=>({value:x.id,label:'Day '+x.day+' · '+x.module+' · '+x.topic}))??[],true),selection('module','Module',MODULES),entry('topic','Session topic'),number('trainingDay','Training day',1,60,'1'),date(),entry('activity','Activity (optional)',true),entry('computer','Computer practice (optional)',true),note('Session notes')]
    },(b,v)=>{
      if(v.date<b.start||v.date>b.end)fail('Choose a date within the batch schedule.')
      const existing=b.sessions.find(x=>x.id===v.session)
      const session={id:v.session||id('SES'),day:Number(v.trainingDay),date:v.date,module:v.module,topic:v.topic,activity:v.activity||'',computer:v.computer||'',status:existing?.status??'Planned',note:v.note} satisfies Session
      return {sessions:[...b.sessions.filter(x=>x.id!==session.id),session].sort((a,b)=>a.day-b.day)}
    }),
    {...batch('Mark session / module complete',(s,_scope,v)=>{
      const target=s.batches.find(batch=>batch.id===v.record)
      const pending=target?.sessions.filter(session=>session.status!=='Completed')??[]
      const mode=v.mode||'Session'
      return [
        {...selection('mode','Completion type',['Session','Module']),value:'Session'},
        mode==='Session'
          ? {...selection('session','Session',pending.map(session=>({value:session.id,label:`Day ${session.day} · ${session.module} · ${session.topic}` }))),placeholder:target?'No eligible options':'Select a batch first'}
          : {...selection('module','Module',[...new Set(pending.map(session=>session.module))]),placeholder:target?'No eligible options':'Select a batch first'},
        ...(mode==='Session'?[{...selection('status','New status',['Completed','Rescheduled','Cancelled']),value:'Completed'}]:[]),
        date('date','Date',localToday()),note()
      ]
    },(target,v)=>{
      if(!v.date||v.date<target.start||v.date>localToday()&&v.status!=='Rescheduled')fail('Choose a valid completion or session date.')
      if(v.mode==='Module'){
        if(!target.sessions.some(session=>session.module===v.module&&session.status!=='Completed'))fail('Choose a module that is not yet completed.')
        return {sessions:target.sessions.map(session=>session.module===v.module&&session.status!=='Completed'?{...session,status:'Completed',date:session.date>v.date?v.date:session.date,note:v.note}:session)}
      }
      if(!target.sessions.some(session=>session.id===v.session&&session.status!=='Completed'))fail('Choose a session that is not yet completed.')
      const status=(['Completed','Rescheduled','Cancelled'] as const).find(status=>status===v.status)??'Completed'
      return {sessions:target.sessions.map(session=>session.id===v.session?{...session,status,date:v.date,note:v.note}:session)}
    }),saveLabel:'Mark complete'},
    batch('Add trainer note',fieldList(date(),note('Trainer note',false)),()=>({}))
  ],
  Assessment:[
    assess,
    {title:'Upload assessment results',fields:fieldList(csv(assessmentHeader)),apply:(s,v)=>{
      const incoming=importRows(v.csv,assessmentHeader)
      const people=[...s.people]
      for(const [candidate,phaseValue,date,...scores] of incoming){
        const i=people.findIndex(p=>candidateAliases(p).includes(candidate))
        const phase=phases.find(x=>x===phaseValue)
        if(!phase||i<0||!isDate(date)||scores.some(n=>n===''||!Number.isFinite(Number(n))||Number(n)<0||Number(n)>100))return fail('Check candidate IDs, phase, dates, and scores between 0 and 100.')
        people[i]=withAssessment(people[i],phase,date,Object.fromEntries(DOMAINS.map((d,n)=>[d,Number(scores[n])])))
      }
      return {...s,people}
    }},
    person('Record missing-assessment reason',fieldList(selection('reason','Missing-assessment reason',['Candidate absent','Assessment rescheduled','Instrument pending','Accessibility adjustment pending','Other']),note()),(_p,v)=>({missingAssessment:v.reason})),
    {title:'Configure improvement threshold',fields:s=>[number('threshold','Minimum improvement in points',0,100,String(s.threshold))],apply:(s,v)=>({...s,threshold:Number(v.threshold)})}
  ],
  'Employment Readiness':[
    trainerReadiness,{...profile,title:'Create / update candidate profile'},verify,
    person('Upload or create resume',(_s,_scope,v)=>[selection('mode','Resume source',['Created in demo','Attached fictional resume']),...(v.mode==='Attached fictional resume'?[{key:'resume',label:'Fictional resume (PDF or text)',type:'resume'} as const]:[entry('version','Resume version or reference')]),date()],(p,v)=>{
      requireDate(v.date,p.contacted,'Resume date')
      return {checks:{...p.checks,'Current resume':v.date},events:[...p.events,event('Resume updated',v.date,v.mode+' · '+(v.resume||v.version))]}
    }),
    person('Record interview preparation',fieldList(date(),note('Preparation completed',false)),(p,v)=>({checks:{...p.checks,'Interview preparation':v.date}})),
    person('Capture job preferences',fieldList(selection('role','Preferred role',JOBS),selection('district','Preferred location',DISTRICTS),selection('relocation','Relocation willingness',['Yes','No','With support']),entry('travel','Travel or accommodation needs'),entry('access','Accessibility or workplace support'),date()),(p,v)=>({
      preferences:{role:v.role,location:v.district,relocation:v.relocation,travel:v.travel,access:v.access},
      checks:{...p.checks,'Job preference':v.date,'Preferred location':v.date,'Relocation willingness':v.date,'Travel and accommodation needs':v.date,'Accessibility or workplace support':v.date},
      events:[...p.events,event('Job preferences updated',v.date,[v.role,v.district,v.relocation,v.travel,v.access].join(' · '))]
    })),
    updateChecks,
    person('Mark placement-ready',fieldList(date(),selection('signoff','Trainer sign-off',['Confirmed']),note()),(p,v)=>{
      const checks={...p.checks,'Trainer sign-off':v.date}
      if(!readiness({...p,checks},v.date))fail('Complete the training and outstanding readiness items before sign-off.')
      requireDate(v.date,p.trained,'Readiness date')
      return {checks,ready:v.date}
    }),
    map,
    person('Record an approved exception',fieldList(entry('approver','Approving role'),date(),note('Accommodation or exception rationale',false)),(p,v)=>({checks:{...p.checks,'Approved accommodation or exception':v.date},events:[...p.events,event('Accommodation or exception approved',v.date,v.approver+' · '+v.note)]}))
  ],
  'Placement & Retention':[
    {title:'Add Placement Record',target:'person',fields:(s,_scope,v)=>[
      selection('placementEmployer','Employer',s.employers.filter(e=>e.active).map(e=>({value:e.id,label:e.name}))),
      selection('placementVacancy','Vacancy',s.employers.find(e=>e.id===v.placementEmployer)?.vacancies.filter(x=>current(x)).map(x=>({value:x.id,label:x.role+' · '+x.location+' · '+x.seats+' positions'}))??[]),
      entry('role','Role'),date('date','Appearance date'),selection('placementOutcome','Outcome',['Interview scheduled','Selected','Rejected','No-show','Offer received','Placed']),number('income','Monthly income if placed (₹)',0,1000000,'0'),entry('rejectionReason','Rejection reason if rejected',true),entry('nextStep','Next step')
    ],apply:(s,v)=>{
      const p=s.people.find(x=>x.key===v.record)??fail('Choose a candidate.')
      if(!hasEnrollment(p))fail('Enroll the candidate before recording this update.')
      const outcome=(['Interview scheduled','Selected','Rejected','No-show','Offer received','Placed'] as PlacementOutcome[]).find(x=>x===v.placementOutcome)??fail('Choose an outcome.')
      if(outcome==='Rejected'&&!v.rejectionReason)fail('Record the rejection reason.')
      if(outcome==='Placed'&&Number(v.income)<=0)fail('Record income for a placed candidate.')
      const employer=s.employers.find(e=>e.id===v.placementEmployer)??fail('Choose an employer.')
      const vacancy=employer.vacancies.find(x=>x.id===v.placementVacancy)??fail('Choose a vacancy.')
      const attempt:PlacementAttempt={id:id('PLA'),candidateKey:p.key,candidateId:p.candidateId,batch:p.batch,centre:p.centre,employerId:employer.id,vacancyId:vacancy.id,role:v.role||vacancy.role,date:v.date,outcome,income:Number(v.income)||undefined,rejectionReason:v.rejectionReason,nextStep:v.nextStep}
      const previous=s.placementAttempts.filter(a=>a.candidateKey===p.key).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,2)
      const placementAttempts=[...s.placementAttempts.filter(a=>a.candidateKey!==p.key),attempt,...previous]
      const placed=outcome==='Placed'
      const people=s.people.map(x=>x.key===p.key?{...x,employer:employer.id,vacancy:vacancy.id,role:attempt.role,interview:v.date,interviewResult:outcome,offer:['Offer received','Placed'].includes(outcome)?v.date:x.offer,joining:placed?v.date:x.joining,verified:placed?v.date:x.verified,salary:placed?Number(v.income):x.salary,nextFollow:placed?month(v.date,1):x.nextFollow,events:[...x.events,event('Placement appearance · '+outcome,v.date,v.nextStep)]}:x)
      const employers=s.employers.map(e=>e.id!==employer.id?e:{...e,vacancies:e.vacancies.map(x=>x.id===vacancy.id&&placed?{...x,seats:Math.max(0,x.seats-1),open:x.seats-1>0}:x)})
      return {...s,people,employers,placementAttempts}
    }},
    person('Add interview',fieldList(date('date','Interview date'),note('Interview details')), (p,v)=>{
      if(!p.match||v.date<p.match)fail('Map the candidate to a vacancy before scheduling the interview.')
      return {interview:v.date,interviewResult:'Scheduled'}
    }),
    person('Record interview result',fieldList(selection('result','Interview result',['Attended','Selected','Rejected','No-show']),date(),note()),(p,v)=>{
      if(!p.interview||v.date<p.interview||v.date>AS_OF)fail('Record a scheduled interview first and use a valid outcome date.')
      return {interviewResult:v.result}
    }),
    person('Record offer',fieldList(date('date','Offer date'),note('Offer terms',false)),(p,v)=>{
      if(p.interviewResult!=='Selected')fail('Record a selected interview outcome before logging an offer.')
      requireDate(v.date,p.interview,'Offer date')
      return {offer:v.date}
    }),
    person('Verify joining',fieldList(date('joined','Actual joining date'),date('date','Verification date'),number('salary','Fictional monthly salary (₹)',1,1000000,'18000'),note('Verification evidence',false)),(p,v)=>{
      if(!p.offer)fail('Record an offer before verifying a new joining.')
      requireDate(v.joined,p.offer,'Joining date');requireDate(v.date,v.joined,'Verification date')
      return {joining:v.joined,verified:v.date,salary:Number(v.salary),nextFollow:p.nextFollow||month(v.joined,3)}
    }),
    person('Complete suitability check',fieldList(...SUITABILITY.map(c=>selection(c,c,['Meets criterion','Needs review'])),date(),note('Evidence or adjustment')), (p,v)=>{
      if(!p.joining)fail('Record joining before completing the suitability check.')
      return {suitability:Object.fromEntries(SUITABILITY.map(c=>[c,v[c]==='Meets criterion']))}
    }),
    person('Schedule retention follow-up',(s,_scope,v)=>{const p=s.people.find(p=>p.key===v.record);const latest=p?[p.joining,...Object.values(p.followups).map(f=>f.date)].filter(Boolean).sort().at(-1)??p.joining:'';return [date('next','Next follow-up date',latest?month(latest,3):month(AS_OF,3)),note('Three-month follow-up plan')]},(p,v)=>{
      if(!p.joining||v.next<p.joining)fail('Schedule a follow-up on or after joining.')
      const latest=[p.joining,...Object.values(p.followups).map(f=>f.date)].filter(Boolean).sort().at(-1)??p.joining
      if(v.next<month(latest,3))fail('Schedule the next follow-up at least three months after the joining or latest follow-up date.')
      return {nextFollow:v.next}
    }),placementFollow,
    person('Record workplace challenge and action',fieldList(date(),entry('challenge','Workplace challenge'),note('Agreed action',false)),(p,v)=>{
      if(!p.joining)fail('Record a joining before logging a workplace challenge.')
      return {events:[...p.events,event('Workplace challenge and action',v.date,v.challenge+' · '+v.note)]}
    }),
    { ...placementFollow,title:'Record exit reason',fields:fieldList({key:'state',label:'Employment status',options:['Exited'],value:'Exited'},selection('milestone','Retention milestone',MILESTONES.map(String)),date(),note('Exit reason',false))}
  ],
  Employers:[
    {title:'Add employer',fields:fieldList(entry('company','Fictional company name'),selection('location','Location',DISTRICTS),date('next','Next action date',day(AS_OF,7)),note('Engagement context')),apply:(s,v)=>{
      if(s.employers.some(e=>e.name.toLowerCase()===v.company.toLowerCase()))fail('A fictional employer with this name already exists.')
      return {...s,employers:[...s.employers,{id:id('EMP'),name:v.company,location:v.location,active:true,quality:'Partially verified',vacancies:[],engagements:[],events:[event('Employer added',AS_OF,v.note)],next:v.next}]}
    }},
    employer('Log engagement',fieldList(date(),selection('mode','Contact mode',['Call','Email','Site visit','Placement drive']),date('next','Next action date',day(AS_OF,7)),note('Outcome and next action',false)),(e,v)=>{
      requireDate(v.date,'','Engagement date')
      if(v.next<v.date)fail('The next action must be on or after the engagement date.')
      return {next:v.next,engagements:[...e.engagements,event(v.mode,v.date,v.note)]}
    }),
    employer('Add vacancy',fieldList(selection('role','Role',JOBS),selection('location','Role location',DISTRICTS),number('seats','Vacancies',1,500,'3'),date('closes','Closing date',day(AS_OF,30)),selection('considered','Disability type considered',DISABILITIES),entry('access','Accessibility considerations')), (e,v)=>({vacancies:[...e.vacancies,{id:id('VAC'),role:v.role,location:v.location,seats:Number(v.seats),closes:v.closes,access:v.access,considered:v.considered,open:true}]})),
    employer('Update vacancy',(s,_scope,v)=>[selection('vacancy','Vacancy',s.employers.find(e=>e.id===v.record)?.vacancies.map(x=>({value:x.id,label:x.role+' · '+x.location}))??[]),number('seats','Available positions',0,500,'1'),date('closes','Closing date',day(AS_OF,30)),entry('access','Accessibility considerations')],(e,v)=>({vacancies:e.vacancies.map(x=>x.id===v.vacancy?{...x,seats:Number(v.seats),closes:v.closes,access:v.access,open:Number(v.seats)>0}:x)})),
    employer('Close vacancy',(s,_scope,v)=>[selection('vacancy','Vacancy',s.employers.find(e=>e.id===v.record)?.vacancies.filter(x=>x.open).map(x=>({value:x.id,label:x.role+' · '+x.location}))??[]),note('Closure reason',false)],(e,v)=>({vacancies:e.vacancies.map(x=>x.id===v.vacancy?{...x,open:false}:x)})),
    map,
    employer('Schedule placement drive',fieldList(date('date','Drive date',day(AS_OF,14)),entry('location','Drive location'),note('Role and interview details',false)),(e,v)=>({next:v.date,events:[...e.events,event('Placement drive scheduled',v.date,v.location+' · '+v.note)]})),
    employer('Record employer feedback',fieldList(date(),note('Employer feedback',false)),()=>({})),
    employer('Change employer status',fieldList(selection('status','Employer status',['Active','Inactive']),note('Reason',false)),(_e,v)=>({active:v.status==='Active'}))
  ],
}
export function formFields(action:Action,s:Store,scope:Scope,v:Fields) {
  if(action===trainerReadiness){
    const batchId=v.batch??s.people.find(person=>person.key===v.record)?.batch
    return [
      {...selection('batch','Batch ID',batchOptions({...s,batches:scope.batches})),value:batchId},
      {...selection('record','Candidate',peopleOptions({...scope,people:scope.people.filter(person=>batchId&&person.batch===batchId&&hasEnrollment(person))})),placeholder:batchId?'No eligible options':'Select a batch first'},
      ...action.fields(s,scope,v)
    ]
  }
  if(action===assign){
    const people=s.people.filter(waitingForEnrollment)
    return [
      {...selection('record','Candidate',peopleOptions({...scope,people},p=>p.registration?.registrationId??'')),placeholder:'No registered candidates waiting for enrolment'},
      ...action.fields(s,scope,v),
    ]
  }
  const scopedPeople=action===placementFollow?scope.people.filter(p=>hasEnrollment(p)&&hasPlacement(s,p))
    :action.title==='Add Placement Record'||ACTIONS.Training.includes(action)||ACTIONS['Employment Readiness'].includes(action)||ACTIONS['Placement & Retention'].includes(action)
      ?scope.people.filter(hasEnrollment):scope.people
  if(action===registerCandidate){
    const people=scope.people.filter(person=>readyForRegistration(person)||person.registered&&person.key===v.record)
    return [{...selection('record','Candidate',peopleOptions({...scope,people},mobilisationId)),placeholder:noReadyCandidates},...action.fields(s,scope,v)]
  }
  const target=action.target
  const options=target==='person'?peopleOptions({...scope,people:scopedPeople}):target==='batch'?batchOptions({...s,batches:scope.batches}):employerOptions(scope)
  return [...(target?[selection('record',target==='person'?'Candidate':target==='batch'?'Batch':'Employer',options)]:[]),...action.fields(s,scope,v)]
}
export const quickAction=person('Add candidate note',fieldList(date(),note('Follow-up note',false)),()=>({}))
export const recordActions=(page:Page,target:Action['target'])=>ACTIONS[page].filter(a=>a.target===target)
export const candidateDefaults=(p:Participant)=>({record:p.key,employer:p.employer})
