import { writeFileSync } from 'node:fs'
import { createApp, describeApi } from './app'

async function run() {
  const app = await createApp()
  writeFileSync('openapi.json', JSON.stringify(describeApi(app), null, 2) + '\n')
  await app.close()
}
void run()
