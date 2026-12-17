import type {Participant} from './data.ts'

export const registrationVisit='Interested – registration visit planned'
const followupResponses=new Set(['Interested – needs follow-up','Waiting list','Call back later','No response','Busy','Switched off'])
export const needsOutreachFollowup=(response:string)=>followupResponses.has(response)
export const noReadyCandidates='No candidates are ready for registration. Complete the pending steps in 2.10 Mobilised candidates.'

export function indiaDate(date=new Date()){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)
}

export function registrationSteps(contactOutcome:string,documentsVerified:boolean){
  return {visit:contactOutcome===registrationVisit,documents:documentsVerified}
}

export function readyForRegistration(person:Participant){
  const {visit,documents}=registrationSteps(person.contactOutcome,Boolean(person.checks['Documents verified']))
  return !person.registered&&visit&&documents
}

export function registrationReadiness(person:Participant){
  const {visit,documents}=registrationSteps(person.contactOutcome,Boolean(person.checks['Documents verified']))
  if(person.registered)return 'Registered'
  if(visit&&documents)return 'Ready'
  return visit?'Pending: documents not verified':documents?'Pending: registration visit not planned':'Pending: registration visit not planned and documents not verified'
}

export class FieldError extends Error{
  readonly field:string
  readonly values:Record<string,string|number>
  readonly dates:Record<string,string>
  constructor(field:string,message:string,values:Record<string,string|number>={},dates:Record<string,string>={}){
    super(message)
    this.field=field
    this.values=values
    this.dates=dates
  }
}

export function checkRegistrationCandidate(person?:Participant){
  if(!person)throw new FieldError('record','Choose a candidate who is ready for registration.')
  if(person.registered)throw new FieldError('record','{name} is already registered. Use Edit in 2.11 Registered candidates.',{name:person.name})
  const {visit,documents}=registrationSteps(person.contactOutcome,Boolean(person.checks['Documents verified']))
  if(!visit&&!documents)throw new FieldError('record','{name} still needs a planned registration visit and verified documents. Complete both steps in 2.10.',{name:person.name})
  if(!visit)throw new FieldError('record','{name} no longer has a planned registration visit. Set Contact response to Interested – registration visit planned in 2.10.',{name:person.name})
  if(!documents)throw new FieldError('record','{name} has unverified documents. Change Documents status to Verified in 2.10.',{name:person.name})
}

export function validCalendarDate(value:string){
  return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
}

type Boundary={date:string;label:string}
export function checkMobilisationDate(field:string,label:string,value:string,{min,max}: {min?:Boundary;max?:Boundary}={}){
  if(!validCalendarDate(value))throw new FieldError(field,value?'{field} ({value}) is not a valid date. Choose a calendar date.':'Choose {field}.',{field:label,value})
  if(min?.date&&value<min.date)throw new FieldError(field,'{field} ({value}) is before {limitLabel} ({limit}). Choose {limit} or later.',{field:label,limitLabel:min.label},{value,limit:min.date})
  if(max?.date&&value>max.date)throw new FieldError(field,'{field} ({value}) is after {limitLabel} ({limit}). Choose {limit} or earlier.',{field:label,limitLabel:max.label},{value,limit:max.date})
}

export const todayBoundary=(date=indiaDate())=>({date,label:'Today'})
