import createClient from 'openapi-fetch'
import type { paths } from './schema.js'

export function createLocalClient(token?:string) {
  return createClient<paths>({
    baseUrl:'http://127.0.0.1:4000',
    cache:'no-store',
    redirect:'error',
    headers:token ? {Authorization:'Bearer '+token} : {}
  })
}
