import {normalizePhone} from '../contracts/registration'
import {authService,client} from './live-auth'
import {AreaError} from '../contracts/areas'
import {canReadVolunteers,canEditVolunteers,mapVolunteers,mapVolunteerDetail,type VolunteerService} from '../contracts/volunteers'
async function guard(signal?:AbortSignal){const identity=await authService.restore(signal);if(!identity)throw new AreaError('SESSION_EXPIRED');if(!canReadVolunteers(identity))throw new AreaError('FORBIDDEN');return identity}
export const volunteerService:VolunteerService={
 async load(signal){const identity=await guard(signal);return mapVolunteers(await client.organization('/volunteers','GET',undefined,signal),identity)},
 async detail(id,signal){const identity=await guard(signal);return mapVolunteerDetail(await client.organization(`/volunteers/${encodeURIComponent(id)}`,'GET',undefined,signal),identity,id)},
 async update(input,signal){const identity=await guard(signal);if(!canEditVolunteers(identity))throw new AreaError('FORBIDDEN');const next={...input,name:input.name.trim(),phone:normalizePhone(input.phone),reason:input.reason.trim()};const d=await client.organization(`/volunteers/${encodeURIComponent(input.id)}`,'PUT',next,signal);const snapshot=mapVolunteers(d.snapshot,identity);const record=snapshot.records.find(r=>r.id===input.id);const audit=record?.history.at(-1)
  if(!record||typeof d.replayed!=='boolean'||record.version!==input.version+1||record.name!==input.name.trim()||record.branchId!==input.branchId||record.supervisorId!==input.supervisorId||record.state!==input.state||!record.sensitive||record.sensitive.phone!==next.phone||record.sensitive.birthDate!==input.birthDate||record.sensitive.gender!==input.gender||audit?.actorId!==identity.id||audit.reason!==input.reason.trim())throw new AreaError('INVALID_RESPONSE');return {identity,record,replayed:d.replayed}
 },
}
