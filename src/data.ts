import {migrateCandidateLifecycle,migrateLegacyRegistrationIds} from './registration.ts'
import {migrateAttendance} from './training.ts'
export const AS_OF = '2026-11-23'
export const CENTRES = ['Bengaluru North', 'Hesaraghatta', 'Mysuru', 'Hubballi']
export const DISTRICTS = ['Bengaluru Urban', 'Bengaluru Rural', 'Mysuru', 'Dharwad', 'Mandya', 'Tumakuru']
export const PROJECTS = ['Project Udaan', 'Project Samarth', 'Project Pragati']
export const SOURCES = ['Government job fair', 'Community visit', 'Telecalling', 'Social media', 'Alumni referral', 'School or college', 'Panchayat visit', 'MRW/VRW referral', 'Community event', 'Walk-in']
export const MOBILISERS = ['Mobiliser 1', 'Mobiliser 2', 'Mobiliser 3', 'Mobiliser 4', 'Mobiliser 5']
export const CONTACT_OUTCOMES = ['Interested – registration visit planned','Interested – needs follow-up','Waiting list','Not interested','Already contacted','Call back later','No response','Busy','Switched off','Out of service','Wrong number','Ineligible – age','Ineligible – education','Working / unavailable'] as const
export const GENDERS = ['Woman', 'Man', 'Non-binary', 'Prefer not to say']
export const DISABILITIES = ['Locomotor', 'Deaf or hard of hearing', 'Low vision', 'Intellectual', 'Multiple disabilities', 'Missing data']
export const EDUCATION = ['Secondary', 'Higher secondary', 'Diploma', 'Graduate', 'Missing data']
export const MODULES = ['Retail', 'General', 'Soft Skills', 'Computer', 'English', 'Interview Readiness'] as const
export const DOMAINS = MODULES
export const JOBS = ['Retail associate', 'Data entry operator', 'Customer support', 'Inventory assistant', 'Office assistant']
export const NONJOIN = ['Travel barriers', 'Training schedule', 'Accommodation needs', 'Family commitments', 'Chose another opportunity']
export const DROPOUT = ['Health or access barrier', 'Travel constraints', 'Family commitments', 'Employment opportunity']
export const QUALITY = ['Verified', 'Partially verified', 'Missing data'] as const
export const FOLLOW_STATES = ['Same employer', 'Different employer', 'Exited', 'Unreachable', 'Unverified', 'Missing data'] as const
export const MILESTONES = [1, 3, 6, 12, 24] as const
export const CHECKS = ['Individual profile', 'Documents verified', 'Current resume', 'Interview preparation', 'Job preference', 'Preferred location', 'Relocation willingness', 'Travel and accommodation needs', 'Accessibility or workplace support', 'Trainer sign-off', 'Approved accommodation or exception'] as const
export const SUITABILITY = ['Skills fit', 'Preference fit', 'Location fit', 'Accessibility fit'] as const
export type Check = typeof CHECKS[number]
export type Quality = typeof QUALITY[number]
export type FollowState = typeof FOLLOW_STATES[number]
export type Milestone = typeof MILESTONES[number]
export type Phase = 'Baseline' | 'Midline' | 'Endline' | 'Weekly'
export type Event = {id: string; date: string; label: string; note?: string}
export type Assessment = {id: string; phase: Phase; date: string; scores: Record<string, number>; maxScore?:number; attempt?:number}
export type Vacancy = {id: string; role: string; location: string; seats: number; closes: string; access: string; considered: string; open: boolean}
export type Employer = {id: string; name: string; location: string; active: boolean; quality: Quality; vacancies: Vacancy[]; engagements: Event[]; events: Event[]; next: string}
export type Session = {id: string; day:number; date: string; module: string; topic:string; activity:string; computer:string; status: 'Planned' | 'Completed' | 'Rescheduled' | 'Cancelled'; note?:string}
export type AttendanceMark = {status:'P'|'A'|'D';reason?:string;other?:string;inherited?:boolean;reentry?:boolean}
export type AttendanceSheet = {day:number|null;date:string;marks:Record<string,AttendanceMark>}
export type TrainingMovement = {date:string;kind:'dropout'|'reentry';reason?:string}
export type Batch = {attendanceSheets?:AttendanceSheet[];id: string; centre: string; project: string; start: string; end: string; seats: number; sessions: Session[]; events: Event[]}
export type PlacementOutcome = 'Interview scheduled'|'Selected'|'Rejected'|'No-show'|'Offer received'|'Placed'
export type PlacementAttempt = {id:string;candidateKey:string;candidateId:string;batch:string;centre:string;employerId:string;vacancyId:string;role:string;date:string;outcome:PlacementOutcome;income?:number;rejectionReason?:string;nextStep:string}
export type Preferences = {role:string;location:string;relocation:string;travel:string;access:string}
export type Registration = {registrationId?:string;date:string;dateOfBirth:string;disabilityPercentage:string;udid:string;aadhaarLast4:string;email:string;address:string;guardianName:string;guardianContact:string;alternateContact:string;emergencyContact:string;medications:string;allergies:string;residenceRequired:string;accommodationNeeds:string;mediaConsent:string;rulesAcknowledged:string;managerApproval:string}
export type Participant = {
  key: string; participantId: string; candidateId: string; mobilisationId?:string; previousRegistrationId?:string; batch: string; previousBatches: string[]; centre: string; project: string
  name:string; phone:string; contacted: string; district: string; gender: string; disability: string; education: string; source: string; mobiliser: string; contactOutcome:string; quality: Quality; registration?:Registration
  eligibility: 'Eligible' | 'Ineligible' | 'Pending'; response: 'Interested' | 'Declined' | 'Unreachable' | 'Pending'; outcome: 'Registered' | 'Enrolled' | 'Did not join' | 'Pending'; nonjoin: string; nextContact: string; duplicate: boolean
  registered:string; enrolled: string; trained: string; dropout: string; dropoutReason: string; reentry: string; trainingMovements?:TrainingMovement[]; attendanceCompletion?:string; attendance: {date:string;present:boolean;sessionId?:string;day?:number}[]
  assessments: Assessment[]; missingAssessment: string; checks: Partial<Record<Check, string>>; ready: string; preferences?: Preferences; match: string; employer: string; vacancy: string; role: string
  interview: string; interviewResult: string; offer: string; joining: string; verified: string; salary?: number; suitability: Partial<Record<typeof SUITABILITY[number], boolean>>
  followups: Partial<Record<Milestone, {id: string; date: string; state: FollowState; note: string; sameEmployer?:string; currentIncome?:number; reasonLeaving?:string; nextStep?:string}>>; nextFollow: string; events: Event[]
}
export type Store = {people: Participant[]; batches: Batch[]; employers: Employer[]; placementAttempts:PlacementAttempt[]; threshold: number}
export const id = (prefix: string) => prefix + '-' + crypto.randomUUID().slice(0, 8)
export function day(date: string, offset: number) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}
export function month(date: string, offset: number) {
  const d = new Date(date + 'T00:00:00Z')
  const original = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + offset)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(original, last))
  return d.toISOString().slice(0, 10)
}
export const fmtDate = (s: string) => s ? new Intl.DateTimeFormat('en-IN', {day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z')) : '—'
export const event = (label: string, date = AS_OF, note = ''): Event => ({id:id('EV'), label, date, note})
export const current = (v: Vacancy, date = AS_OF) => v.open && v.seats > 0 && v.closes >= date

const syllabusRows:[number,typeof MODULES[number],string,string,string][] = [
  [1,'Retail','Introduction to Retail','Activity','Typing – 1'],[2,'Retail','Retail Industry in India','Activity','Typing – 2'],[3,'Retail','Latest Trends in Retail','Activity','Typing – 3'],[4,'Retail','Career in Retail','Activity','Typing – 4'],
  [5,'Retail','Customer Service: Service with a Smile','Activity','Typing – 5'],[6,'Retail','Customer Service: Steps to a Great Service Experience','Activity','Typing – 6'],[7,'Retail','Customer Service: Handling Complaints','Activity','Typing – 7'],[8,'Retail','Cashiering – P1','Activity','Typing – 8'],[9,'Retail','Cashiering – P2','Activity','Typing – 9'],[10,'Retail','Retail Math','Activity','Typing – 10'],
  [11,'Retail','My Retail, Post-COVID (1/2)','Activity','Excel – 1'],[12,'Retail','My Retail, Post-COVID (2/2)','Activity','Excel – 2'],[13,'Retail','Health & Safety (store & fire safety)','Activity','Excel – 3'],[14,'Retail','Retail Exposure Visit','Activity','Excel – 4'],
  [15,'General','Expert Session (Industry Speaker)','Activity','Excel – 5'],[16,'General','Mid-Assessment','Activity','Resume – 1'],
  [17,'Soft Skills','Corporate Sensitization','Activity','Resume – 2'],[18,'Soft Skills','Personal Hygiene & Care','Activity','Resume – 3 + PPT – 1'],[19,'Soft Skills','Retail Grooming','Activity','PPT – 2'],[20,'Soft Skills','Improving Social Skills & Personal Branding (1/2)','Activity','PPT – 3'],
  [21,'Soft Skills','Improving Social Skills & Personal Branding (2/2)','Activity','Weak-area practice'],[22,'Soft Skills','Communication & Interpersonal Skills (1/2)','Activity','Weak-area practice'],[23,'Soft Skills','Communication & Interpersonal Skills (2/2)','Activity','Weak-area practice'],[24,'Soft Skills','Planning & Organizing','Activity','Weak-area practice'],
  [25,'Soft Skills','Teamwork','Activity','Weak-area practice'],[26,'Soft Skills','Goal Setting','Activity','Weak-area practice'],[27,'Soft Skills','Personality Development','Activity','Weak-area practice'],[28,'Soft Skills','Values, Ethics & Integrity','Activity','Weak-area practice'],[29,'Soft Skills','Health & Nutrition','Activity','Weak-area practice'],
  [30,'General','Expert Session (Volunteering)','Activity','Weak-area practice'],[31,'Computer','MS Word','Activity','Weak-area practice'],[32,'Computer','MS Excel','Activity','Weak-area practice'],[33,'Computer','Internet and Email','Activity','Weak-area practice'],
  [34,'English','English practice – Day 34','','Weak-area practice'],[35,'English','English practice – Day 35','','Weak-area practice'],[36,'English','English practice – Day 36','','Weak-area practice'],[37,'English','English practice – Day 37','','Weak-area practice'],[38,'English','English practice – Day 38','','Weak-area practice'],
  [39,'Interview Readiness','Cracking an Interview (1/2): hiring process and resume','Activity','Weak-area practice'],[40,'Interview Readiness','Cracking an Interview (2/2): interview preparation','Activity','Weak-area practice'],[41,'Interview Readiness','Alumni Speak','Activity','Weak-area practice'],[42,'Interview Readiness','Mock Interviews','Activity','Weak-area practice'],
  [43,'General','Revision & Doubt Clearing','Activity','Weak-area practice'],[44,'General','Final Assessment','Activity','Weak-area practice']
]
export const SYLLABUS_TEMPLATE = syllabusRows.map(([day,module,topic,activity,computer])=>({day,module,topic,activity,computer}))
export const sessionsForBatch=(batchId:string,start:string):Session[]=>SYLLABUS_TEMPLATE.map(item=>({id:batchId+'-S'+String(item.day).padStart(2,'0'),day:item.day,date:day(start,item.day-1),module:item.module,topic:item.topic,activity:item.activity,computer:item.computer,status:'Planned'}))
export function newPerson(candidateId: string, contacted: string): Participant {
  return {key:id('KEY'),participantId:'',candidateId,name:'',phone:'',batch:'',previousBatches:[],centre:'',project:'',contacted,district:'',gender:'',disability:'',education:'',source:'',mobiliser:'',contactOutcome:'',quality:'Partially verified',eligibility:'Pending',response:'Pending',outcome:'Pending',nonjoin:'',nextContact:'',duplicate:false,registered:'',enrolled:'',trained:'',dropout:'',dropoutReason:'',reentry:'',attendance:[],assessments:[],missingAssessment:'',checks:{},ready:'',match:'',employer:'',vacancy:'',role:'',interview:'',interviewResult:'',offer:'',joining:'',verified:'',suitability:{},followups:{},nextFollow:'',events:[]}
}
export function seedLegacy(): Store {
  let randomState = 75129
  const rand = () => { randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0; return randomState / 4294967296 }
  const pick = <T,>(items: readonly T[]) => items[Math.floor(rand()*items.length)]
  const employers = Array.from({length:18}, (_, i): Employer => {
    const name = ['Asterfield Retail','Blue Loom Services','Copperleaf Commerce','Daymark Operations','Elmway Logistics','Fieldstone Support','Green Acre Stores','Harbour Lane Services','Ivory Grove Retail','Juniper Desk','Kitebridge Supply','Lakefront Assist','Meadowline Services','Northwind Market','Oaktrail Operations','Pinebloom Digital','Rivergrain Distribution','Saffron Vale Retail'][i]
    const location = pick(DISTRICTS)
    return {id:'EMP-'+String(i+1).padStart(3,'0'),name,location,active:i<15,quality:i%6?'Verified':'Partially verified',next:day(AS_OF,i%4===0?-i:i+3),
      vacancies:Array.from({length:i%3+1},(_,v)=>({id:'VAC-'+(i+1)+'-'+(v+1),role:JOBS[(i+v)%JOBS.length],location,seats:2+(i+v)%8,closes:day(AS_OF,i%5===0?-5:i+10),open:i<15,access:pick(['Step-free access','Flexible shifts','Screen-reader compatible','Accessibility review pending']),considered:pick(DISABILITIES.slice(0,-1))})),
      engagements:Array.from({length:20},(_,n)=> n<15&&rand()<.24||n>=15&&rand()<.42 ? null : {id:'ENG-'+i+'-'+n,date:day(month('2025-03-05',n),i%14),label:'Employer check-in',note:'Discussed role access and interview availability'}).filter(e=>e!==null),events:[]}
  })
  const batches: Batch[] = []
  const people: Participant[] = []
  const placementAttempts:PlacementAttempt[] = []
  for (let period=0; period<33; period++) {
    const startMonth = month('2024-03-01',period)
    const batchCount = period>24 ? 2+(period%3===0?1:0) : 1
    for (let offset=0; offset<batchCount; offset++) {
      const centre = CENTRES[(period+offset)%4]
      const project = PROJECTS[(period+offset*2)%3]
      const start = day(startMonth, 10+offset*3)
      const end = day(start,44)
      const batch = 'BT-'+start.slice(2,7).replace('-','')+'-'+(offset+1)
      const seats = 24+(period+offset)%5
      const sessions: Session[] = sessionsForBatch(batch,start).map(session=>({...session,status:session.date>AS_OF?'Planned':rand()<.91?'Completed':rand()<.7?'Rescheduled':'Cancelled'}))
      batches.push({id:batch,centre,project,start,end,seats,sessions,events:[]})
      const reach = 33 + Math.floor(rand()*12) + (period>24 ? period-24 : 0)
      for (let k=0; k<reach; k++) {
        const seq = String(people.length+1).padStart(4,'0')
        const contacted = day(start,-(k%12))
        const p = newPerson('C-'+seq,contacted)
        Object.assign(p,{key:'K-'+seq,participantId:rand()<.014?'':'P-'+seq,name:'Demo Candidate '+seq,phone:'•••• '+String(1000+Number(seq)%9000),batch:rand()<.018?'':batch,centre:rand()<.013?'':centre,project,district:pick(DISTRICTS),gender:pick(['Woman','Man','Woman','Man','Woman','Man','Man',...GENDERS]),disability:pick(['Locomotor','Locomotor','Locomotor',...DISABILITIES]),education:pick(EDUCATION),source:'Telecalling',mobiliser:MOBILISERS[(period+k)%MOBILISERS.length],duplicate:rand()<.021,quality:pick(['Verified','Verified','Verified','Verified','Partially verified','Missing data'])})
        const enrolled = k < Math.floor(seats*(.68+((period+offset)%7)*.043))
        p.eligibility = enrolled || rand()<.67 ? 'Eligible' : rand()<.6 ? 'Pending' : 'Ineligible'
        p.response = enrolled || rand()<.59 ? 'Interested' : pick(['Declined','Unreachable','Pending'])
        p.contactOutcome=p.response==='Interested'?pick(CONTACT_OUTCOMES.slice(0,3)):p.response==='Declined'?pick(['Not interested','Already contacted','Working / unavailable']):p.response==='Unreachable'?pick(['No response','Busy','Switched off','Out of service','Wrong number']):''
        if(p.response==='Interested'&&p.quality==='Verified')p.checks['Documents verified']=day(contacted,1)
        p.outcome = enrolled ? 'Enrolled' : rand()<.65 ? 'Did not join' : 'Pending'
        if (!enrolled) {
          p.nonjoin = p.outcome==='Did not join' && rand()<.92 ? pick(NONJOIN) : ''
          p.nextContact = p.outcome==='Pending' ? day(AS_OF,(k%17)-8) : ''
          people.push(p)
          continue
        }
        p.enrolled=start
        p.registered=day(start,-Math.min(12,2+k%10))
        p.registration={date:p.registered,dateOfBirth:'2000-01-01',disabilityPercentage:String(35+(k%45)),udid:'Demo UDID '+seq,aadhaarLast4:String(1000+Number(seq)%9000),email:'',address:'Fictional demonstration address',guardianName:'Demo guardian',guardianContact:'•••• 2001',alternateContact:'',emergencyContact:'Demo contact · •••• 2002',medications:'',allergies:'',residenceRequired:k%3===0?'Yes':'No',accommodationNeeds:k%4===0?'Accessibility review requested':'',mediaConsent:k%5===0?'No':'Yes',rulesAcknowledged:'Yes',managerApproval:'Approved'}
        const dropout = rand()<.08
        if (dropout && day(start,10)<=AS_OF) {
          p.dropout=day(start,10+k%12)
          if(p.dropout>AS_OF) p.dropout=AS_OF
          p.dropoutReason=pick(DROPOUT)
          if(rand()<.32 && day(start,26)<=AS_OF) { p.reentry=day(start,26); if(batches.length>1)p.previousBatches=[batches[batches.length-2].id] }
        }
        const attendanceProbability = rand()<.13?.64:.92
        p.attendance = sessions.filter(session=>session.date<=AS_OF).map(session=>({date:session.date,sessionId:session.id,present:rand()<attendanceProbability})).filter(a=>(!p.dropout || a.date<p.dropout || (p.reentry && a.date>=p.reentry)))
        if (end<=AS_OF && (!p.dropout || p.reentry) && rand()<.97) p.trained=end
        const baseline = Math.round(32+rand()*37)
        const phases: [Phase,number,number,number][] = [['Baseline',2,.97,0],['Endline',43,.94,17]]
        p.assessments=phases.flatMap(([phase,offset,prob,improve],n)=>{
          const date=day(start,offset)
          if(date>AS_OF || (phase==='Endline' && !p.trained) || rand()>prob) return []
          return [{id:p.candidateId+'-A'+n,phase,date,maxScore:100,attempt:1,scores:Object.fromEntries(DOMAINS.map(d=>[d,Math.min(100,Math.round(baseline+improve+(rand()-.48)*23))]))}]
        })
        if (p.trained && p.assessments.some(a=>a.phase==='Endline') && rand()<.89) {
          const readyDate=day(end,4)
          for (const check of CHECKS.slice(0,-1)) if(readyDate<=AS_OF && rand()<.968) p.checks[check]=readyDate
          if(p.checks['Job preference']) p.preferences={role:JOBS[(period+k)%JOBS.length],location:DISTRICTS[(period+offset+k)%DISTRICTS.length],relocation:['Yes','No','With support'][k%3],travel:k%4?'No support requested':'Discuss accessible commuting',access:k%3?'Review role requirements':'Discuss workplace adjustments'}
          if(CHECKS.slice(0,-1).every(c=>p.checks[c])) p.ready=readyDate
        }
        if (p.trained && !p.assessments.some(a=>a.phase==='Endline') && rand()<.52) p.missingAssessment=pick(['Participant absent','Assessment rescheduled','Instrument pending'])
        if(p.ready && day(p.ready,7)<=AS_OF && rand()<.86) {
          const employer=pick(employers)
          const vacancy=pick(employer.vacancies)
          p.match=day(p.ready,7); p.employer=employer.id;p.vacancy=vacancy.id;p.role=vacancy.role
          if(day(p.match,5)<=AS_OF && rand()<.95) {
            p.interview=day(p.match,5);p.interviewResult=rand()<.87?'Selected':'Rejected'
            if(p.interviewResult==='Selected' && day(p.interview,5)<=AS_OF) {
              p.offer=day(p.interview,5)
              if (day(p.offer,10)<=AS_OF && rand()<.91) {
                p.joining=day(p.offer,10);p.verified=rand()<.91?day(p.joining,2):''
                if(p.verified>AS_OF)p.verified=''
                p.salary=Math.round((12400+rand()*10600)/100)*100
                if(rand()<.91) for (const criterion of SUITABILITY) p.suitability[criterion]=rand()<.95
                for(const milestone of MILESTONES) {
                  const due=month(p.joining,milestone)
                  if(due<=AS_OF) {
                    const z=rand()
                    const state=z<.52?'Same employer':z<.66?'Different employer':z<.77?'Exited':z<.88?'Unreachable':z<.95?'Unverified':'Missing data'
                    const exitReasons=['Commute or relocation','Hours or workload','Workplace access','Other opportunity']
                    if (state!=='Missing data') p.followups[milestone]={id:p.candidateId+'-F'+milestone,date:due,state,note:state==='Exited'?pick(exitReasons):''}
                  }
                }
                const pending=MILESTONES.find(n=>!p.followups[n] || ['Unreachable','Unverified'].includes(p.followups[n]?.state??''))
                p.nextFollow=pending?month(p.joining,pending):''
              }
            }
          }
        }
        if(p.interview){
          const outcome:PlacementOutcome=p.verified?'Placed':p.offer?'Offer received':p.interviewResult==='Rejected'?'Rejected':p.interviewResult==='Selected'?'Selected':'Interview scheduled'
          placementAttempts.push({id:'PLA-'+seq+'-1',candidateKey:p.key,candidateId:p.candidateId,batch:p.batch,centre:p.centre,employerId:p.employer,vacancyId:p.vacancy,role:p.role,date:p.interview,outcome,income:p.salary,rejectionReason:outcome==='Rejected'?'Role or location mismatch':'',nextStep:outcome==='Placed'?'Post-placement follow-up':'Review another suitable vacancy'})
          for(let prior=1;prior<Math.min(3,k%4);prior++)placementAttempts.push({id:'PLA-'+seq+'-'+(prior+1),candidateKey:p.key,candidateId:p.candidateId,batch:p.batch,centre:p.centre,employerId:employers[(period+k+prior)%employers.length].id,vacancyId:'',role:JOBS[(period+k+prior)%JOBS.length],date:day(p.interview,-prior*7),outcome:'Rejected',rejectionReason:['Distance','Shift timing','Role mismatch'][prior%3],nextStep:'Map to another vacancy'})
        }
        people.push(p)
      }
    }
  }
  return migrateAttendance(migrateLegacyRegistrationIds({people,batches,employers,placementAttempts,threshold:12}))
}

export function seed():Store {return migrateCandidateLifecycle(seedLegacy()).store}
