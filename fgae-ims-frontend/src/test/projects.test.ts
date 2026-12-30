import {beforeAll,afterAll,expect,it,vi} from 'vitest'
import {webcrypto} from 'node:crypto'
import {authService} from '../mocks/auth'
import {projectService} from '../mocks/projects'
import {projectSummaries} from '../mocks/portfolio'
import {accessScopes} from '../mocks/user-access'
import {mapProjects,mapProjectDetail,mapProjectImpact,mapProjectUpdated,validateProject,validateProjectEdit,projectEditBlocked,canReadProjects,canCreateProject,canEditProject,canReadProjectRecord,mapProjectCreated,type ProjectInput,type ProjectEditInput} from '../services/contracts/projects'
import { AuthClient } from '../services/http/auth-client'
import { accounts } from '../mocks/identities'
const files=vi.hoisted(()=>new Map<string,unknown>())
vi.mock('../mocks/registration-store',()=>({readRegistrationItem:vi.fn(async(k:string)=>files.get(k)??null),writeRegistrationItem:vi.fn(async(k:string,v:unknown)=>files.set(k,v)),updateDraft:vi.fn()}))
beforeAll(()=>vi.stubGlobal('crypto',webcrypto));afterAll(()=>vi.unstubAllGlobals())
const login=(email='super.admin@example.test')=>authService.signIn({email,password:'Demo-only-2026!'})
const input=(patch:Partial<ProjectInput>={}):ProjectInput=>({code:'PROJECT-NEW',name:'New project',description:'Community education objectives',startDate:'2027-01-01',endDate:'2027-12-31',reason:'Approved new programme',idempotencyKey:crypto.randomUUID(),...patch})
it('permits only ready admins or paired project managers; creation is admin only',async()=>{await expect(projectService.load()).rejects.toMatchObject({code:'SESSION_EXPIRED'});const pm=accounts.find(a=>a.email==='project.manager@example.test')!;expect(canReadProjects(pm)).toBe(true);expect(canCreateProject(pm)).toBe(false);expect(canReadProjects({...pm,mustChangePassword:true})).toBe(false);expect(canReadProjects({...pm,grants:[{role:'PROJECT_MANAGER',scope:{kind:'branch',id:'fictional-project-a'}}]})).toBe(false);await login('volunteer@example.test');await expect(projectService.load()).rejects.toMatchObject({code:'FORBIDDEN'})})
it('limits manager reads and linked people to the assigned project without private fields',async()=>{await login('project.manager@example.test');const s=await projectService.load();expect(s.records.map(r=>r.id)).toEqual(['fictional-project-a']);const d=await projectService.detail('fictional-project-a');expect(d.people).toHaveLength(1);expect(Object.keys(d.people[0]!)).toEqual(['id','name','workIds']);expect(d.evidence).toHaveLength(2);expect(d.budgets[0]?.availableMinor).toBe(250000);await expect(projectService.detail('fictional-project-b')).rejects.toMatchObject({code:'FORBIDDEN'});await expect(projectService.create(input())).rejects.toMatchObject({code:'FORBIDDEN'})})
it('creates planned projects with an atomic audit, shared overview and assignable access scope',async()=>{const actor=await login();const result=await projectService.create(input({code:' new-code ',name:' New programme '}));expect(result.record).toMatchObject({code:'NEW-CODE',name:'New programme',state:'PLANNED',version:1,summary:{availableMinor:0,work:[],allowances:[]}});expect(result.record.history[0]).toMatchObject({actorId:actor.id,reason:'Approved new programme'});expect((await projectService.detail(result.record.id)).people).toEqual([]);expect(projectSummaries().find(p=>p.id===result.record.id)?.name).toBe('New programme');expect(accessScopes().some(s=>s.kind==='project'&&s.id===result.record.id)).toBe(true)})
it('validates actual Gregorian dates, ordered ranges, objectives and audit reason',()=>{for(const patch of [{startDate:'2027-02-29'},{endDate:'2026-12-31'},{description:' '},{reason:'no'},{code:'bad code'},{startDate:'0001-01-01'}])expect(()=>validateProject(input(patch))).toThrow();expect(validateProject(input({startDate:'2028-02-29',endDate:'2028-02-29'})).startDate).toBe('2028-02-29')})
it('serializes duplicates and replays a key without creating duplicate projects',async()=>{await login();const i=input();const pair=await Promise.all([projectService.create(i),projectService.create(i)]);expect(pair.map(p=>p.replayed).sort()).toEqual([false,true]);expect(pair[0]?.record.id).toBe(pair[1]?.record.id);await expect(projectService.create({...i,name:'Changed'})).rejects.toMatchObject({code:'CONFLICT'});await expect(projectService.create({...i,idempotencyKey:crypto.randomUUID()})).rejects.toMatchObject({code:'DUPLICATE'});expect((await projectService.load()).records).toHaveLength(3)})
it('rejects incomplete, outside scope, inconsistent and private responses',async()=>{const actor=await login();const d=await projectService.detail('fictional-project-a');expect(()=>mapProjects({...d,complete:false},actor)).toThrow();expect(()=>mapProjects({...d,ownerId:'another'},actor)).toThrow();expect(()=>mapProjectDetail({...d,people:d.people.map(p=>({...p,email:'private@example.test'}))},actor,d.record.id)).toThrow();expect(()=>mapProjectDetail({...d,evidence:[]},actor,d.record.id)).toThrow();expect(()=>mapProjectDetail({...d,budgets:[]},actor,d.record.id)).toThrow();const manager=await login('project.manager@example.test');const foreign={...d.record,id:'fictional-project-b'};expect(()=>mapProjects({...d,ownerId:manager.id,records:[foreign]},manager)).toThrow()})
it('rejects mismatched create acknowledgments',async()=>{const actor=await login();const i=input();const r=await projectService.create(i);const snapshot={...(await projectService.load()),records:[r.record]};expect(mapProjectCreated({snapshot,replayed:false},actor,i).record.id).toBe(r.record.id);expect(()=>mapProjectCreated({snapshot,replayed:false},actor,{...i,description:'Different objectives'})).toThrow()})
it('fails storage and aborted requests without partial writes',async()=>{await login();const before=localStorage.getItem('fgae.synthetic.areas.v1');const spy=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('quota')});await expect(projectService.create(input())).rejects.toMatchObject({code:'STORAGE_UNAVAILABLE'});spy.mockRestore();expect(localStorage.getItem('fgae.synthetic.areas.v1')).toBe(before);const controller=new AbortController();controller.abort();await expect(projectService.create(input(),controller.signal)).rejects.toThrow();expect(localStorage.getItem('fgae.synthetic.areas.v1')).toBe(before)})

it('does not widen project scope through an invalid global grant paired with a valid assignment',()=>{const pm=accounts.find(a=>a.email==='project.manager@example.test')!;const i={...pm,grants:[...pm.grants,{role:'SUPER_ADMIN' as const,scope:{kind:'global' as const,id:'wrong'}}]};expect(canReadProjectRecord(i,'fictional-project-a')).toBe(true);expect(canReadProjectRecord(i,'fictional-project-b')).toBe(false);expect(canCreateProject(i)).toBe(false)})

const editInput=(old:{id:string;code:string;name:string;description:string;startDate:string;endDate:string;state:'DRAFT'|'SUBMITTED'|'APPROVED'|'REJECTED'|'PLANNED'|'ACTIVE'|'COMPLETED'|'CANCELLED';version:number},patch:Partial<ProjectEditInput>={}):ProjectEditInput=>({
  id:old.id,code:old.code,name:old.name,description:old.description,startDate:old.startDate,endDate:old.endDate,state:old.state,version:old.version,reason:'Approved project update',idempotencyKey:crypto.randomUUID(),...patch,
})

it('reports project impact and blocks unsafe date shrinkage, completion, or cancellation',async()=>{
  await login()
  const impact=await projectService.impact('fictional-project-a')
  expect(impact).toMatchObject({projectId:'fictional-project-a',activities:4,activeActivities:3,openAllocations:1,minActivityStart:'2026-11-02',maxActivityEnd:'2026-12-02'})
  const current=(await projectService.detail('fictional-project-a')).record
  await expect(projectService.update(editInput(current,{startDate:'2026-11-03'}))).rejects.toMatchObject({code:'IMPACT_BLOCKED'})
  await expect(projectService.update(editInput(current,{endDate:'2026-12-01'}))).rejects.toMatchObject({code:'IMPACT_BLOCKED'})
  await expect(projectService.update(editInput(current,{state:'COMPLETED'}))).rejects.toMatchObject({code:'IMPACT_BLOCKED'})
  await expect(projectService.update(editInput(current,{state:'CANCELLED'}))).rejects.toMatchObject({code:'IMPACT_BLOCKED'})
})

it('allows assigned project manager edits within scope while protecting code and cancelled restore',async()=>{
  await login('super.admin@example.test')
  const empty=(await projectService.create(input({code:'MGR-EDIT-1',name:'Manager lifecycle project'}))).record
  await projectService.update(editInput(empty,{state:'CANCELLED',reason:'Cancel empty planned project'}))
  const pm=await login('project.manager@example.test')
  expect(canEditProject(pm,'fictional-project-a')).toBe(true)
  expect(canEditProject(pm,'fictional-project-b')).toBe(false)
  const current=(await projectService.detail('fictional-project-a')).record
  await expect(projectService.update(editInput(current,{code:'PM-RENAMED'}))).rejects.toMatchObject({code:'FORBIDDEN'})
  await expect(projectService.update(editInput(current))).rejects.toMatchObject({code:'VALIDATION'})
  const updated=await projectService.update(editInput(current,{endDate:'2027-01-31',description:'Extended outreach objectives',reason:'Extended year-end timeline'}))
  expect(updated.record).toMatchObject({id:'fictional-project-a',code:current.code,endDate:'2027-01-31',version:current.version+1})
  expect(updated.record.history.at(-1)).toMatchObject({actorId:pm.id,action:'UPDATE',before:{endDate:'2026-12-31'},after:{endDate:'2027-01-31'}})
  await expect(projectService.update(editInput(current,{name:'Stale version write'}))).rejects.toMatchObject({code:'CONFLICT'})
  await expect(projectService.impact('fictional-project-b')).rejects.toMatchObject({code:'FORBIDDEN'})
  const saBlocked=projectEditBlocked({code:'A1',name:'N',description:'Desc text',startDate:'2026-01-01',endDate:'2026-12-31',state:'CANCELLED'},{code:'A1',name:'N',description:'Desc text',startDate:'2026-01-01',endDate:'2026-12-31',state:'PLANNED'},{...await projectService.impact('fictional-project-a'),activeActivities:0,unsettledAllowances:0,pendingPayments:0,availableMinor:0,minActivityStart:null,maxActivityEnd:null},pm)
  expect(saBlocked).toBe('restore')
})

it('runs full lifecycle transitions, replays edit receipts across later edits, and validates live update contracts',async()=>{
  const admin=await login()
  let r=(await projectService.create(input({code:'LIFE-01',name:'Lifecycle programme'}))).record
  for(const [state,action] of [['ACTIVE','ACTIVATE'],['COMPLETED','COMPLETE'],['CANCELLED','CANCEL'],['PLANNED','RESTORE']] as const){
    const res=await projectService.update(editInput(r,{state,reason:`Transition to ${state}`}))
    r=res.record
    expect(r.history.at(-1)?.action).toBe(action)
  }
  const firstChange=editInput(r,{name:'Renamed lifecycle first',reason:'First update revision'})
  const firstRes=await projectService.update(firstChange)
  await projectService.update(editInput(firstRes.record,{name:'Renamed lifecycle second',reason:'Second update revision'}))
  const replay=await projectService.update(firstChange)
  expect(replay.replayed).toBe(true)
  expect(replay.record.name).toBe('Renamed lifecycle first')
  await expect(projectService.update({...firstChange,name:'Tampered replay'})).rejects.toMatchObject({code:'CONFLICT'})

  expect(()=>validateProjectEdit({...firstChange,version:0})).toThrow()
  const impact=await projectService.impact(firstRes.record.id)
  expect(()=>mapProjectImpact({...impact,activeActivities:impact.activities+1},admin,firstRes.record.id)).toThrow()
  expect(()=>mapProjectUpdated({snapshot:{ownerId:admin.id,complete:true,generatedAt:new Date().toISOString(),records:[firstRes.record]},replayed:false},admin,{...firstChange,version:firstChange.version+1})).toThrow()

  const fetcher=vi.fn(async(url:string,init?:RequestInit)=>{
    if(url.endsWith('/impact')) return new Response(JSON.stringify({success:true,data:impact}),{status:200,headers:{'Content-Type':'application/json'}})
    if(init?.method==='PUT') return new Response(JSON.stringify({success:true,data:{snapshot:{ownerId:admin.id,complete:true,generatedAt:new Date().toISOString(),records:[firstRes.record]},replayed:false}}),{status:200,headers:{'Content-Type':'application/json'}})
    return new Response(JSON.stringify({code:'UNAVAILABLE'}),{status:503})
  })
  const liveClient=new AuthClient('/api',fetcher as unknown as typeof fetch)
  expect(await liveClient.organization(`/projects/${firstRes.record.id}/impact`,'GET')).toMatchObject({projectId:firstRes.record.id})
  const putBody={...firstChange}
  const putAck=await liveClient.organization(`/projects/${firstRes.record.id}`,'PUT',putBody) as {snapshot:unknown;replayed:boolean}
  expect(mapProjectUpdated(putAck,admin,firstChange).record.name).toBe('Renamed lifecycle first')
  expect(fetcher).toHaveBeenLastCalledWith(`/api/projects/${firstRes.record.id}`,expect.objectContaining({method:'PUT',headers:expect.objectContaining({'Idempotency-Key':firstChange.idempotencyKey})}))
})
