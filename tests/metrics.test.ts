import assert from 'node:assert/strict'
import {test} from 'node:test'
import {AS_OF,CHECKS,month,newPerson,seed} from '../src/data.ts'
import type {Store} from '../src/data.ts'
import {FILTERS,comparison,metrics,readiness,retention,scoped} from '../src/metrics.ts'
import {mobilisationId} from '../src/registration.ts'
import {ACTIONS,MOBILISATION_CSV_HEADER} from '../src/actions.ts'

const emptyStore=():Store=>({people:[],batches:[],employers:[],placementAttempts:[],threshold:12})

test('Outreach and enrolment count stable participant IDs once across records and batches',()=>{
  const p={...newPerson('C-1','2026-09-01'),participantId:'P-1',registered:'2026-09-10',enrolled:'2026-09-15',batch:'BT-02',centre:'Hubballi',previousBatches:['BT-01']}
  const items=[p,{...p,key:'another-record',candidateId:'C-dup'},newPerson('C-2','2026-10-01')]
  const cards=metrics('Overview',scoped({...emptyStore(),people:items},FILTERS))
  assert.equal(cards[0].value,2)
  assert.equal(cards[1].value,100)
  assert.equal(cards[1].num,1)
  assert.equal(cards[1].den,1)
})

test('Verified job-joining rate excludes offers and unverified starts',()=>{
  const base={...newPerson('C-1','2025-01-01'),enrolled:'2025-01-10',centre:'Mysuru',batch:'BT-1',trained:'2025-02-23',offer:'2025-03-12'}
  const people=[base,{...base,key:'2',participantId:'P-2',joining:'2025-03-15'},{...base,key:'3',participantId:'P-3',joining:'2025-03-15',verified:'2025-03-20'}]
  const m=metrics('Overview',scoped({...emptyStore(),people},FILTERS)).find(card=>card.name==='Verified job-joining rate')!
  assert.equal(m.num,1)
  assert.equal(m.den,3)
  assert.deepEqual(m.records?.map(p=>p.key),['3'])
})

test('Retention includes all due starters, even with missing, unreachable or unverified outcomes',()=>{
  const base={...newPerson('C-1','2024-11-01'),joining:'2025-01-20'}
  const people=([
    ['1','Same employer'],['2','Different employer'],['3','Exited'],['4','Unreachable'],['5','Unverified'],['6','Missing data']
  ] as const).map(([key,state])=>({...base,key,participantId:'P-'+key,followups:state==='Missing data'?{}:{12:{id:'F-'+key,date:'2026-01-20',state,note:''}}}))
  people.push({...base,key:'recent',participantId:'P-7',joining:'2026-09-01',followups:{}})
  const m=metrics('Overview',scoped({...emptyStore(),people},FILTERS)).find(card=>card.name==='12-month retention')!
  assert.equal(m.num,2)
  assert.equal(m.den,6)
  assert.equal(m.eligibleRecords?.length,6)
  assert.equal(retention(people[3],12,AS_OF),'Unreachable')
  assert.equal(retention(people[6],12,AS_OF),'Not yet due')
})

test('A full reporting month compares with the preceding calendar month',()=>{
  const store=seed()
  const selected={...FILTERS,start:'2026-10-01',end:'2026-10-31'}
  const prior=comparison(store,selected)
  assert.equal(prior.start,'2026-09-01')
  assert.equal(prior.at,'2026-09-30')
  assert.ok(prior.people.every(p=>p.contacted.startsWith('2026-09')))
  assert.equal(scoped(store,{...FILTERS,fy:'2025–26'}).at,'2026-03-31')
  assert.equal(comparison(store,{...FILTERS,fy:'2025–26'}).at,'2025-03-31')
})

test('Readiness accommodation covers support fields and still requires essential documentation',()=>{
  const p={...newPerson('C-1','2026-05-01'),trained:'2026-06-14',checks:Object.fromEntries(CHECKS.map(check=>[check,'2026-06-20']))}
  delete p.checks['Travel and accommodation needs']
  assert.equal(readiness(p,AS_OF),true)
  delete p.checks['Documents verified']
  assert.equal(readiness(p,AS_OF),false)
  assert.equal(month('2025-01-31',1),'2025-02-28')
})

test('Missing denominators render as unavailable instead of zero percent',()=>{
  const cards=metrics('Overview',scoped(emptyStore(),FILTERS))
  const retentionCard=cards.find(card=>card.name==='12-month retention')!
  assert.equal(retentionCard.value,null)
  assert.equal(retentionCard.den,0)
})

test('Mobilisation cards follow assigned, response, ready, and registered stages',()=>{
  const assigned=newPerson('C-1','2026-11-01')
  const responded={...newPerson('C-2','2026-11-01'),key:'K-2',participantId:'P-2',contactOutcome:'Busy',response:'Unreachable' as const}
  const ready={...newPerson('C-3','2026-11-01'),key:'K-3',participantId:'P-3',contactOutcome:'Interested – registration visit planned',contactOutcome:'Interested – registration visit planned',response:'Interested' as const,eligibility:'Eligible' as const,checks:{'Documents verified':'2026-11-02'}}
  const registered={...ready,key:'K-4',participantId:'P-4',candidateId:'C-4',registered:'2026-11-10'}
  const cards=metrics('Mobilisation',scoped({...emptyStore(),people:[assigned,responded,ready,registered]},FILTERS))
  assert.deepEqual(cards.slice(0,4).map(card=>card.value),[4,3,2,1])
  assert.ok((cards[2].value??0)>=(cards[3].value??0))
})

test('Registration and enrollment are separate workflow actions',()=>{
  assert.equal(ACTIONS.Mobilisation[0].title,'Upload target list')
  assert.equal(ACTIONS.Mobilisation.some(action=>action.title==='Add target candidate'),false)
  const candidate={...newPerson('C-1','2026-11-01'),key:'K-1',name:'Demo Candidate',phone:'9000000001',contactOutcome:'Interested – registration visit planned',response:'Interested' as const,eligibility:'Eligible' as const,checks:{'Documents verified':'2026-11-02'}}
  const batch={id:'BT-DEMO',centre:'Hubballi',project:'Project Udaan',start:'2026-11-10',end:'2026-12-20',seats:25,sessions:[],events:[]}
  const store={...emptyStore(),people:[candidate],batches:[batch]}
  const action=ACTIONS.Mobilisation.find(action=>action.title==='Register candidate')
  assert.ok(action)
  const updated=action.apply(store,{record:'K-1',centre:'Hubballi',name:'Demo Candidate',dob:'2000-01-01',gender:'Woman',disability:'Locomotor',disabilityPercentage:'40',udid:'DEMO-UDID',aadhaarLast4:'1234',education:'Secondary',phone:'9000000001',email:'',district:'Dharwad',address:'Fictional address',guardianName:'Demo guardian',guardianContact:'9000000002',alternateContact:'',emergencyContact:'Demo contact 9000000003',medications:'',allergies:'',residenceRequired:'No',accommodationNeeds:'',batch:'BT-DEMO',rulesAcknowledged:'Yes',mediaConsent:'No',declaration:'Yes',managerApproval:'Approved',date:'2026-11-10'})
  assert.equal(updated.people[0].registered,'2026-11-10')
  assert.equal(updated.people[0].enrolled,'')
  assert.equal(updated.people[0].registration?.registrationId,'2026-DEM-0001')
  assert.equal(updated.people[0].centre,'')
  assert.equal(updated.people[0].batch,'')
  assert.equal(updated.people[0].candidateId,'')
  const enroll=ACTIONS.Training.find(action=>action.title==='Enroll candidate')
  assert.ok(enroll)
  const fields={record:'K-1',centre:'Hubballi',batch:'BT-DEMO',date:'2026-11-10',note:''}
  assert.throws(()=>enroll.apply(store,fields),/Register the candidate/)
  assert.throws(()=>enroll.apply(updated,{...fields,centre:'Mysuru'}),/selected centre/)
  assert.throws(()=>enroll.apply({...updated,people:[{...updated.people[0],dropout:'2026-11-12'}]},fields),/already been allotted/)
  const enrolled=enroll.apply(updated,fields)
  assert.equal(enrolled.people[0].candidateId,'2026-HUB-DEMO-001')
  assert.equal(enrolled.people[0].registration?.registrationId,'2026-DEM-0001')
  assert.throws(()=>enroll.apply(enrolled,fields),/already been allotted/)
  assert.equal(enrolled.people[0].enrolled,'2026-11-10')
  assert.equal(enrolled.people[0].centre,'Hubballi')
})

test('A placed appearance is retained in the latest three and reduces vacancy availability',()=>{
  const candidate={...newPerson('C-1','2026-01-01'),key:'K-1',participantId:'P-1',registered:'2026-01-02',enrolled:'2026-01-03',batch:'BT-1',centre:'Mysuru'}
  const employer={id:'EMP-1',name:'Demo Employer',location:'Mysuru',active:true,quality:'Verified' as const,next:'',engagements:[],events:[],vacancies:[{id:'VAC-1',role:'Retail associate',location:'Mysuru',seats:2,closes:AS_OF,access:'Step-free access',considered:'Locomotor',open:true}]}
  const store={...emptyStore(),people:[candidate],employers:[employer]}
  const action=ACTIONS['Placement & Retention'].find(action=>action.title==='Add Placement Record')
  assert.ok(action)
  const updated=action.apply(store,{record:'K-1',placementEmployer:'EMP-1',placementVacancy:'VAC-1',role:'Retail associate',date:'2026-11-20',placementOutcome:'Placed',income:'18000',rejectionReason:'',nextStep:'1-month follow-up'})
  assert.equal(updated.placementAttempts.length,1)
  assert.equal(updated.employers[0].vacancies[0].seats,1)
  assert.equal(updated.people[0].verified,'2026-11-20')
  assert.equal(updated.people[0].nextFollow,'2026-12-20')
})

test('Mobilisation supports adding an individual candidate',()=>{
  const action=ACTIONS.Mobilisation.find(action=>action.title==='Add candidate')
  assert.ok(action)
  const updated=action.apply(emptyStore(),{name:'Demo Candidate',phone:'9000000001',mobiliser:'Mobiliser 1',date:'2026-11-01',education:'Secondary'})
  assert.equal(updated.people.length,1)
  assert.equal(updated.people[0].name,'Demo Candidate')
  assert.equal(updated.people[0].mobiliser,'Mobiliser 1')
})

test('Trainer readiness form updates stages, preferences and final sign-off together',()=>{
  const candidate={...newPerson('C-1','2026-09-01'),key:'K-1',centre:'Hubballi',batch:'BT-1',enrolled:'2026-09-01',trained:'2026-10-15'}
  const action=ACTIONS['Employment Readiness'].find(action=>action.title==='Update candidate readiness')
  assert.ok(action)
  const updated=action.apply({...emptyStore(),people:[candidate]},{record:'K-1',profileStatus:'Complete',documentsStatus:'Complete',resumeStatus:'Complete',interviewStatus:'Complete',role:'Retail Associate',district:'Dharwad',relocation:'With support',travel:'Local travel support',access:'Step-free workplace',readinessDecision:'Mark placement-ready',date:'2026-11-15',note:'Demo update'})
  assert.equal(updated.people[0].ready,'2026-11-15')
  assert.equal(updated.people[0].preferences?.role,'Retail Associate')
  assert.equal(updated.people[0].checks['Current resume'],'2026-11-15')
})

test('Mobilisation imports accept only mobilisation data and skip repeated IDs',()=>{
  const action=ACTIONS.Mobilisation.find(action=>action.title==='Upload target list')
  assert.ok(action)
  const original=newPerson('C-01','2026-11-01')
  const store={...emptyStore(),people:[original]}
  const header='candidate_id,candidate_name,phone,assigned_date,education'
  const existing='c-01,Existing fictional candidate,9000000000,2026-11-01,Secondary'
  const incoming='C-02,New fictional candidate,9000000001,2026-11-01,Secondary'
  const repeat='c-02,Repeated fictional candidate,9000000002,2026-11-01,Secondary'
  const fields={mobiliser:'Mobiliser 1',csv:[header,existing,incoming,repeat].join('\r\n')}
  const updated=action.apply(store,fields)
  assert.deepEqual(updated.people.map(mobilisationId),['C-01','C-02'])
  assert.equal(updated.people[0],original)
  assert.throws(()=>action.apply(updated,fields),/already exist/)
  const legacy={...fields,csv:'candidate_name,phone,assigned_date,education\nLegacy fictional candidate,9000000003,2026-11-01,Secondary'}
  assert.equal(action.apply(updated,legacy).people.length,3)
  const csv=rows=>({mobiliser:'Mobiliser 1',csv:rows.join('\n')})
  assert.throws(()=>action.apply(updated,csv([header+',centre',incoming+',Mysuru'])),/listed CSV headers/)
  assert.throws(()=>action.apply(updated,csv([header+',registration_id',incoming+',2026-NEW-1001'])),/contains a Registration ID/)
  assert.throws(()=>action.apply(updated,csv([MOBILISATION_CSV_HEADER.join(','),incoming.replace('C-02','2026-HES-2611-2-001')])),/uses .* as a Mobilisation ID/)
  assert.equal(updated.people[1].candidateId,'')
  assert.equal(updated.people[1].centre,'')
})
