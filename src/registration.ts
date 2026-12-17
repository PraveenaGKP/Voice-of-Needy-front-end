import type {Batch,Participant,Store} from './data.ts'

const centreCodes:Record<string,string>={'Bengaluru North':'BLN',Hesaraghatta:'HES',Mysuru:'MYS',Hubballi:'HUB'}
export const registrationValue=(person:Participant)=>person.registration?.registrationId||'—'

function nextLegacyRegistrationId(people:Participant[],batch:Batch,date:string,reserved:string[]=[]){
  const code=centreCodes[batch.centre], suffix=batch.id.replace(/^BT-/,'')
  if(!code||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Choose a registration date, centre and batch.')
  const used=[...reserved,...people.flatMap(person=>person.registration?.registrationId||[])]
  const last=used.reduce((max,id)=>{
    const batchPart=id.split('-').slice(2,-1).join('-')
    return batchPart===suffix?Math.max(max,Number(id.split('-').at(-1))||0):max
  },0)
  if(last>=999)throw Error('This batch has reached its registration ID limit.')
  return `${date.slice(0,4)}-${code}-${suffix}-${String(last+1).padStart(3,'0')}`
}

export function migrateLegacyRegistrationIds(store:Store){
  const people=[...store.people]
  const ordered=people.map((person,index)=>({person,index})).sort((a,b)=>a.person.registered.localeCompare(b.person.registered)||a.person.candidateId.localeCompare(b.person.candidateId))
  for(const {person,index} of ordered){
    if(!person.registration||person.registration.registrationId)continue
    const batch=store.batches.find(batch=>batch.id===person.batch)
    if(batch)people[index]={...person,registration:{...person.registration,registrationId:nextLegacyRegistrationId(people,batch,person.registered||person.registration.date)}}
  }
  return {...store,people}
}


export const identityLock='vnf-ids-candidate-lifecycle'
const registrationPattern=/^(\d{4})-[A-Z]{3}-(\d{4})$/
const candidatePattern=/^(\d{4})-(BLN|HES|MYS|HUB)-(.+)-(\d{3})$/
export const mobilisationId=(person:Participant)=>person.mobilisationId??(candidatePattern.test(person.candidateId)?'':person.candidateId)
export const candidateNumber=(person:Participant)=>candidatePattern.test(person.candidateId)?person.candidateId:''
export const candidateAliases=(person:Participant)=>[person.name,mobilisationId(person),candidateNumber(person),person.registration?.registrationId??'',person.previousRegistrationId??'']
export const hasEnrollment=(person:Participant)=>Boolean(person.enrolled&&person.centre&&person.batch)
export const waitingForEnrollment=(person:Participant)=>Boolean(person.registered&&person.registration?.registrationId&&!person.centre&&!person.batch&&!person.enrolled&&!person.dropout&&!person.previousBatches.length)

function sequence(values:Iterable<string>,pattern:RegExp,match:(parts:RegExpMatchArray)=>boolean,index:number,limit:number){
  let last=0
  for(const value of values){
    const parts=value.match(pattern)
    if(parts&&match(parts))last=Math.max(last,Number(parts[index]))
  }
  if(last>=limit)throw Error('The ID sequence has reached its limit.')
  return last+1
}
export function nextRegistrationId(people:Participant[],name:string,date:string,reserved:string[]=[]){
  const year=date.slice(0,4), letters=(name.match(/[A-Za-z]/g)??[]).slice(0,3).join('').toUpperCase().padEnd(3,'X')
  const used=[...reserved,...people.flatMap(person=>person.registration?.registrationId||[])]
  return year+'-'+letters+'-'+String(sequence(used,registrationPattern,parts=>parts[1]===year,2,9999)).padStart(4,'0')
}
export function nextCandidateId(people:Participant[],batch:Batch,date:string,reserved:string[]=[]){
  const code=centreCodes[batch.centre], suffix=batch.id.replace(/^BT-/,'')
  if(!code)throw Error('Choose an approved centre and batch.')
  const next=sequence([...reserved,...people.map(person=>person.candidateId)],candidatePattern,parts=>parts[3]===suffix,4,999)
  return date.slice(0,4)+'-'+code+'-'+suffix+'-'+String(next).padStart(3,'0')
}

type MigratedIdentity={registration?:string;candidate?:string}
export type IdentityLedger=Record<string,MigratedIdentity>
export const identityLedgerKey='vnf-ids-lifecycle-migration-v1'
const hasDownstream=(person:Participant,placements:Set<string>,attendance:Set<string>)=>Boolean(
  person.attendance.length||person.assessments.length||person.trained||person.ready||person.preferences||person.match||person.joining||
  person.verified||Object.keys(person.followups).length||Object.keys(person.checks).some(check=>check!=='Documents verified')||
  placements.has(person.key)||attendance.has(person.key)
)
export function migrateCandidateLifecycle(store:Store,previous:IdentityLedger={}){
  const placements=new Set(store.placementAttempts.map(attempt=>attempt.candidateKey))
  const attendance=new Set(store.batches.flatMap(batch=>(batch.attendanceSheets??[]).flatMap(sheet=>Object.keys(sheet.marks))))
  const batches=new Map(store.batches.map(batch=>[batch.id,batch]))
  const exceptions:string[]=[]
  const ledger={...previous}
  const people=store.people.map(person=>{
    if(person.registered&&!batches.has(person.batch)&&hasDownstream(person,placements,attendance)){
      exceptions.push(mobilisationId(person)||person.key)
      return person
    }
    const base={...person,mobilisationId:mobilisationId(person),candidateId:candidateNumber(person)}
    if(!person.registered)return {...base,candidateId:'',centre:'',batch:'',project:'',enrolled:'',registration:undefined}
    const batch=batches.get(person.batch)
    if(!batch)return {...base,candidateId:'',centre:'',batch:'',project:'',enrolled:'',outcome:'Registered' as const}
    return {...base,centre:batch.centre,enrolled:person.enrolled||batch.start||person.registered,outcome:'Enrolled' as const}
  })
  const except=new Set(exceptions)
  const registrations=people.map((person,index)=>({person,index})).filter(({person})=>person.registered&&!except.has(mobilisationId(person)||person.key))
    .sort((a,b)=>a.person.registered.localeCompare(b.person.registered)||a.person.key.localeCompare(b.person.key))
  const reserved=Object.values(ledger).flatMap(item=>item.registration??[])
  for(const {index} of registrations){
    const person=people[index], old=person.registration?.registrationId
    const registration=(old&&registrationPattern.test(old)?old:ledger[person.key]?.registration)||nextRegistrationId(people,person.name,person.registered,reserved)
    people[index]={...person,previousRegistrationId:person.previousRegistrationId||(old&&old!==registration?old:undefined),
      registration:{...person.registration!,registrationId:registration,date:person.registration?.date??person.registered}}
    ledger[person.key]={...ledger[person.key],registration}
  }
  const enrollments=registrations.filter(({index})=>hasEnrollment(people[index]))
    .sort((a,b)=>people[a.index].enrolled.localeCompare(people[b.index].enrolled)||a.person.key.localeCompare(b.person.key))
  // Previously assigned IDs stay reserved even if a browser patch no longer references a candidate.
  const reservedCandidates=Object.values(ledger).flatMap(item=>item.candidate??[])
  for(const {index} of enrollments){
    const person=people[index], batch=batches.get(person.batch)!
    const candidateId=person.candidateId||ledger[person.key]?.candidate||nextCandidateId(people,batch,person.enrolled,reservedCandidates)
    people[index]={...person,candidateId}
    ledger[person.key]={...ledger[person.key],candidate:candidateId}
  }
  const indexed=new Map(people.map(person=>[person.key,person]))
  const placementAttempts=store.placementAttempts.map(attempt=>{
    const person=indexed.get(attempt.candidateKey)
    const candidateId=person&&candidateNumber(person)
    return candidateId&&candidateId!==attempt.candidateId?{...attempt,candidateId}:attempt
  })
  return {store:{...store,people,placementAttempts},ledger,exceptions}
}
