import {authService,client} from './live-auth'
import {AreaError} from '../contracts/areas'
import {canReadProjectRecord,canReadProjects,canCreateProject,mapProjects,mapProjectDetail,mapProjectCreated,validateProject,type ProjectService} from '../contracts/projects'
async function guard(signal?:AbortSignal){const i=await authService.restore(signal);if(!i)throw new AreaError('SESSION_EXPIRED');if(!canReadProjects(i))throw new AreaError('FORBIDDEN');return i}
export const projectService:ProjectService={
 async load(signal){const i=await guard(signal);return mapProjects(await client.organization('/projects','GET',undefined,signal),i)},
 async detail(id,signal){const i=await guard(signal);if(!canReadProjectRecord(i,id))throw new AreaError('FORBIDDEN');return mapProjectDetail(await client.organization(`/projects/${encodeURIComponent(id)}`,'GET',undefined,signal),i,id)},
 async create(input,signal){const i=await guard(signal);if(!canCreateProject(i))throw new AreaError('FORBIDDEN');const next=validateProject(input);return mapProjectCreated(await client.organization('/projects','POST',next,signal),i,next)}
}
