import {FieldError,checkMobilisationDate,checkRegistrationCandidate,indiaDate,needsOutreachFollowup,readyForRegistration,todayBoundary} from './mobilisation-rules.ts'
export {indiaDate} from './mobilisation-rules.ts'
import {identityLock} from './registration.ts'
import {ACTIONS} from './actions.ts'
import {CONTACT_OUTCOMES, id} from './data.ts'
import type {Participant,Store} from './data.ts'

export const DEMO_USER='Praveena (demo)'
const storageKey='vnf-ids-mobilisation-register-v1'
export const mobilisationAction=ACTIONS.Mobilisation.find(action=>action.title==='Add candidate')!
export const importAction=ACTIONS.Mobilisation.find(action=>action.title==='Upload target list')!
export const registrationAction=ACTIONS.Mobilisation.find(action=>action.title==='Register candidate')!
const contactAction=ACTIONS.Mobilisation.find(action=>action.title==='Record contact response')!

export type EntryType='Mobilisation'|'Registration'
type Stamp={at:string;by:string}
export type AuditEntry={entered?:Stamp;edited?:Stamp}
export type OutreachFollowup={id:string;date:string;response:string;next:string;note:string}
const outreachDetails=(p:Participant)=>({
  name:p.name,phone:p.phone,contacted:p.contacted,education:p.education,district:p.district,
  gender:p.gender,disability:p.disability,source:p.source,mobiliser:p.mobiliser,duplicate:p.duplicate,
})
export type OutreachDetails=ReturnType<typeof outreachDetails>
type CandidateChanges={
  patch:Partial<Participant>
  created?:Participant
  mobilisation?:AuditEntry
  registration?:AuditEntry
  outreach?:OutreachDetails
  followups?:OutreachFollowup[]
}
export type RegisterState=Record<string,CandidateChanges>
export type Command={
  kind:'add'|'import'|'register'|'edit-registration'|'edit-mobilisation'
  values:Record<string,string>
  eligible?:readonly string[]
}

export function readRegister():RegisterState{
  return JSON.parse(localStorage.getItem(storageKey)??'{}')
}

export function applyRegister(store:Store,register:RegisterState):Store{
  if(!Object.keys(register).length)return store
  const people=store.people.map(p=>{
    const changes=register[p.key]
    return changes?{...p,...changes.patch}:p
  })
  const keys=new Set(people.map(p=>p.key))
  for(const [key,change] of Object.entries(register)){
    if(change.created&&!keys.has(key))people.push({...change.created,...change.patch})
  }
  return {...store,people}
}

export function indiaTime(iso:string,language:'en'|'kn'){
  return new Intl.DateTimeFormat(language==='kn'?'kn-IN':'en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(iso))
}

export function previousFollowups(candidate:Participant,change?:CandidateChanges){
  const saved=change?.followups??[]
  const earlier=candidate.events.filter(event=>['Record contact response','Schedule outreach follow-up','Add candidate note'].includes(event.label))
    .map(event=>({id:event.id,date:event.date,response:'',next:'',note:event.note??''}))
  return [...saved].reverse().concat(earlier).sort((a,b)=>b.date.localeCompare(a.date))
}

export function reviseRegister(current:Store,state:RegisterState,command:Command,now=new Date()){
  const {kind,values}=command
  const stamp={at:now.toISOString(),by:DEMO_USER}
  const today=todayBoundary(indiaDate(now))
  const register={...state}
  if(kind==='add'||kind==='import'){
    if(kind==='add')checkMobilisationDate('date','Assigned date',values.date,{max:today})
    const action=kind==='add'?mobilisationAction:importAction
    const next=action.apply(current,values)
    for(const person of next.people.slice(current.people.length)){
      register[person.key]={patch:{},created:person,mobilisation:{entered:stamp}}
    }
    return {store:next,register}
  }

  const candidate=current.people.find(p=>p.key===values.record)
  if(kind==='register')checkRegistrationCandidate(candidate)
  if(!candidate)throw new FieldError('record','Choose an available record before saving.')
  const previous=state[candidate.key]??{patch:{}}
  let updated:Participant
  let change:CandidateChanges
  if(kind==='register'||kind==='edit-registration'){
    if(kind==='register'&&!command.eligible?.includes(candidate.key))throw new FieldError('record','Choose a candidate who is ready for registration.')
    if(kind==='edit-registration'&&!candidate.registered)throw new FieldError('record','Choose an available record before saving.')
    const next=registrationAction.apply(current,values)
    updated=next.people.find(p=>p.key===candidate.key)!
    change={...previous,outreach:previous.outreach??outreachDetails(candidate),registration:kind==='register'?{entered:stamp}:{...previous.registration,edited:stamp}}
  }else{
    const assignedChanged=values.date!==candidate.contacted
    if(assignedChanged){
      const limit=candidate.registered&&candidate.registered<today.date?{date:candidate.registered,label:'Registration date'}:today
      checkMobilisationDate('date','Assigned date',values.date,{max:limit})
    }
    const details={...(previous.outreach??outreachDetails(candidate)),contacted:values.date,education:values.education,district:values.district,
      gender:values.gender,disability:values.disability,source:values.source,mobiliser:values.mobiliser,duplicate:values.duplicate==='Yes'}
    const checks={...candidate.checks}
    if(values.documents==='Verified')checks['Documents verified'] ||= today.date
    else delete checks['Documents verified']
    const {name,phone,education,district,gender,disability,...shared}=outreachDetails({...candidate,...details})
    updated={...candidate,...shared,checks,...(!candidate.registered?{education,district,gender,disability}:{}),quality:values.documents==='Verified'?'Verified':candidate.quality==='Missing data'?'Missing data':'Partially verified'}
    let followups=previous.followups
    if(values.contactOutcome||values.contactDate||values.next||values.note){
      if(!CONTACT_OUTCOMES.some(outcome=>outcome===values.contactOutcome))throw new FieldError('contactOutcome','Choose a contact response before saving the contact date, follow-up date or notes.')
      checkMobilisationDate('contactDate','Contact date',values.contactDate,{min:{date:values.date,label:'Assigned date'},max:today})
      if(!values.next&&needsOutreachFollowup(values.contactOutcome))throw new FieldError('next','{response} needs a follow-up. Choose the contact date ({date}) or later.',{response:values.contactOutcome},{date:values.contactDate})
      if(values.next)checkMobilisationDate('next','Next follow-up date',values.next,{min:{date:values.contactDate,label:'Contact date'}})
      const latest=previousFollowups(candidate,previous).find(item=>item.response)
      if(!latest||values.contactDate>=latest.date){
        const response=contactAction.apply({...current,people:[updated]},{...values,date:values.contactDate}).people[0]
        updated={...response,events:updated.events,...(candidate.registered?{outcome:candidate.outcome,eligibility:candidate.eligibility,nonjoin:candidate.nonjoin}:{})}
      }
      followups=[...followups??[],{id:id('OUT'),date:values.contactDate,response:values.contactOutcome,next:values.next,note:values.note}]
    }
    change={...previous,outreach:details,followups,mobilisation:{...previous.mobilisation,edited:stamp}}
  }
  const patch={...previous.patch}
  for(const key of Object.keys(updated) as (keyof Participant)[]){
    if(updated[key]!==candidate[key])Object.assign(patch,{[key]:updated[key]})
  }
  register[candidate.key]={...change,patch}
  return {store:{...current,people:current.people.map(p=>p.key===candidate.key?updated:p)},register,readyName:kind==='edit-mobilisation'&&!readyForRegistration(candidate)&&readyForRegistration(updated)?updated.name:undefined}
}

export async function saveRegister(store:Store,visible:RegisterState,command:Command,verifyRevision:()=>Promise<void>){
  if(!navigator.locks)throw Error('This browser cannot safely save candidate records.')
  return navigator.locks.request(identityLock,async()=>{
    const raw=localStorage.getItem(storageKey)
    const latest:RegisterState=raw?JSON.parse(raw):{}
    if(JSON.stringify(latest)!==JSON.stringify(visible)){
      if(command.kind==='register')checkRegistrationCandidate(applyRegister(store,latest).people.find(p=>p.key===command.values.record))
      throw Error('Records changed in another tab. Reload to use the latest version.')
    }
    await verifyRevision()
    const next=reviseRegister(store,latest,command)
    localStorage.setItem(storageKey,JSON.stringify(next.register))
    return next
  })
}
