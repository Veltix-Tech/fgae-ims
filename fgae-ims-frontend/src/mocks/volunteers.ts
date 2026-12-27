import {authService} from './auth'
import {accounts} from './identities'
import {readApplication} from './application'
import {readRegisteredIdentities,readVolunteerSeed,readVolunteerMaintenance,commitVolunteer} from './credentials'
import {organizationBranches,organizationAreas,organizationFacilities,lockedOrganization} from './organization-store'
import {membershipRecords,directoryUsers} from './portfolio'
import { readAssignments, readAllocations, readAttendance } from './operations'
import {registrationConfig} from './registration'
import {AreaError} from '../services/contracts/areas'
import {canReadVolunteers,canEditVolunteers,canReadVolunteerBranch,canEditVolunteerBranch,validateVolunteer,mapVolunteers,mapVolunteerDetail,type VolunteerRecord,type VolunteerService,type VolunteerValues,type VolunteerSnapshot} from '../services/contracts/volunteers'
import type {Identity} from '../services/contracts/auth'
async function guard(signal?:AbortSignal){const i=await authService.restore(signal);signal?.throwIfAborted();if(!i)throw new AreaError('SESSION_EXPIRED');if(!canReadVolunteers(i))throw new AreaError('FORBIDDEN');return i}
function fullRecords():VolunteerRecord[]{
 const identities=new Map([...accounts,...readRegisteredIdentities()].map(i=>[i.id,i]))
 return [...identities.values()].flatMap(i=>{const app=readApplication(i);if(!app||app.status!=='APPROVED')return [];const seed=readVolunteerSeed(i.id);const old=readVolunteerMaintenance(i.id);const fields=seed?.fields??app.fields
  return [{...(old??{id:i.id,name:fields.fullName,branchId:seed?.branchId??fields.branchId,supervisorId:seed?.supervisorId??null,state:'ACTIVE' as const,version:1,createdAt:seed?.createdAt??app.updatedAt,updatedAt:seed?.createdAt??app.updatedAt,sensitive:{email:fields.email,phone:fields.phone,birthDate:fields.birthDate,gender:fields.gender},applicationId:app.id,history:[]}),membership:membershipRecords.find(m=>m.ownerId===i.id)?.status??'NOT_A_MEMBER'}]
 })
}
function supervisors(){return directoryUsers().filter(i=>i.state==='ACTIVE'&&!i.mustChangePassword&&i.grants.some(g=>g.role==='FIELD_SUPERVISOR')).map(i=>({id:i.id,name:i.name,branchIds:organizationBranches().filter(b=>i.grants.some(g=>g.role==='FIELD_SUPERVISOR'&&(g.scope.kind==='global'&&g.scope.id==='*'||g.scope.kind==='area'&&g.scope.id===b.areaId||g.scope.kind==='branch'&&g.scope.id===b.id))).map(b=>b.id)}))}
function project(r:VolunteerRecord,i:Identity){const branch=organizationBranches().find(b=>b.id===r.branchId);if(!branch||!canReadVolunteerBranch(i,branch))return null
 if(!canEditVolunteerBranch(i,branch))return {...r,sensitive:null,applicationId:null,history:r.history.map(h=>({...h,reason:null,privateBefore:null,privateAfter:null}))}
 const owner=[...accounts,...readRegisteredIdentities()].find(a=>a.id===r.id);const original=owner?readApplication(owner):null;const originalBranch=organizationBranches().find(b=>b.id===original?.fields.branchId)
 return {...r,applicationId:originalBranch&&canEditVolunteerBranch(i,originalBranch)?r.applicationId:null}
}
function snapshot(identity:Identity):VolunteerSnapshot{const branches=organizationBranches().filter(b=>canReadVolunteerBranch(identity,b));return mapVolunteers({identity,complete:true,records:fullRecords().flatMap(r=>{const row=project(r,identity);return row?[row]:[]}),branches,supervisors:supervisors().map(s=>({...s,branchIds:s.branchIds.filter(id=>branches.some(b=>b.id===id))})).filter(s=>s.branchIds.length),config:{...structuredClone(registrationConfig),documents:[],branches:registrationConfig.branches.filter(b=>branches.some(x=>x.id===b.id))}},identity)}
function work(id:string){const allWork=readAllocations();const allAtt=readAttendance();return readAssignments().filter(a=>a.volunteerId===id).flatMap(a=>{const w=allWork.find(w=>w.id===a.workId);if(!w?.branchId)return [];const state=a.state==='COMPLETED'||w.state==='COMPLETED'?'COMPLETED':a.state==='TERMINATED'||w.state==='CANCELLED'?'CANCELLED':w.state;return [{id:a.id,title:w.title,state,at:w.dueAt,branchId:w.branchId,facility:organizationFacilities().find(f=>f.id===a.facilityId)?.name??null,supervisor:directoryUsers().find(u=>u.id===a.supervisorId)?.name??null,pendingAttendance:allAtt.filter(t=>t.assignmentId===a.id&&t.verification==='PENDING').length}]})}
const values=(r:VolunteerValues):VolunteerValues=>({name:r.name,branchId:r.branchId,supervisorId:r.supervisorId,state:r.state})
export const volunteerService:VolunteerService={
 async load(signal){return snapshot(await guard(signal))},
 async detail(id,signal){const identity=await guard(signal);const data=snapshot(identity);const record=data.records.find(r=>r.id===id);if(!record)throw new AreaError('NOT_FOUND');const allWork=work(id);return mapVolunteerDetail({...data,record,work:allWork.filter(w=>data.branches.some(b=>b.id===w.branchId)),impact:{version:record.version,activeAssignments:allWork.filter(w=>!['COMPLETED','CANCELLED'].includes(w.state)).length,pendingAttendance:allWork.reduce((n,w)=>n+w.pendingAttendance,0)}},identity,id)},
 async update(input,signal){return lockedOrganization(async()=>{const actor=await guard(signal);if(!canEditVolunteers(actor))throw new AreaError('FORBIDDEN');const result=await commitVolunteer(actor,input.idempotencyKey,JSON.stringify(input),()=>{
  const old=fullRecords().find(r=>r.id===input.id);const beforeBranch=organizationBranches().find(b=>b.id===old?.branchId);if(!old||!beforeBranch||!canEditVolunteerBranch(actor,beforeBranch))throw new AreaError('NOT_FOUND')
  const next=validateVolunteer(input,old,registrationConfig);const branch=organizationBranches().find(b=>b.id===next.branchId);if(!branch||!canEditVolunteerBranch(actor,branch))throw new AreaError('FORBIDDEN')
  const moved=old.branchId!==next.branchId;const placementChanged=moved||old.supervisorId!==next.supervisorId
  const parentActive=branch.state==='ACTIVE'&&organizationAreas().some(a=>a.id===branch.areaId&&a.state==='ACTIVE')
  if((moved||old.state==='INACTIVE'&&next.state==='ACTIVE')&&!parentActive)throw new AreaError('IMPACT_BLOCKED')
  if(next.supervisorId&&(placementChanged||old.state==='INACTIVE'&&next.state==='ACTIVE')&&!supervisors().some(s=>s.id===next.supervisorId&&s.branchIds.includes(next.branchId)))throw new AreaError('VALIDATION')
  const links=work(old.id);if((placementChanged||old.state==='ACTIVE'&&next.state==='INACTIVE')&&links.some(w=>!['COMPLETED','CANCELLED'].includes(w.state)||w.pendingAttendance>0))throw new AreaError('IMPACT_BLOCKED')
  // Keep status and placement decisions independently understandable in immutable history.
  if(placementChanged&&old.state!==next.state)throw new AreaError('VALIDATION')
  const after=values(next);const sensitive={...old.sensitive!,phone:next.phone,birthDate:next.birthDate,gender:next.gender};if(JSON.stringify(values(old))===JSON.stringify(after)&&JSON.stringify(old.sensitive)===JSON.stringify(sensitive))throw new AreaError('VALIDATION')
  const at=new Date().toISOString();const record:VolunteerRecord={...old,...after,sensitive,version:old.version+1,updatedAt:at,history:[...old.history,{id:crypto.randomUUID(),at,actorId:actor.id,actor:actor.name,reason:next.reason,action:moved?'TRANSFER':old.state!==next.state?next.state==='INACTIVE'?'DEACTIVATE':'REACTIVATE':'UPDATE',before:values(old),after,privateBefore:old.sensitive,privateAfter:sensitive}]};return record
 },()=>guard(signal),signal);return {...result,record:project(result.record,actor)!}})},
}
