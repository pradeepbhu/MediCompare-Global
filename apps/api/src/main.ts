import { createApp } from './app'
import { requireDemo } from './database'

async function run() {
  process.loadEnvFile('../../.local/api.env')
  process.env.DATABASE_URL = process.env.API_DATABASE_URL ?? ''
  requireDemo('mc_api')
  const app = await createApp()
  app.enableShutdownHooks()
  await app.listen(4000, '127.0.0.1')
  console.log('Synthetic API ready at http://127.0.0.1:4000/v1')
}
void run()
