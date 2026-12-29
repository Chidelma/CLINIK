import { describe, expect, test } from 'bun:test'

type Step = { run?: string }
type Workflow = { on: Record<string, unknown>, jobs: Record<string, { steps: Step[] }> }

const read = async () => Bun.YAML.parse(await Bun.file('.github/workflows/ci.yml').text()) as Workflow

const commands = (workflow: Workflow) =>
  Object.values(workflow.jobs).flatMap((job) => job.steps.map((step) => step.run))

describe('the GitHub workflow', () => {
  test('runs the tests', async () => {
    expect(commands(await read())).toContain('bun run test')
  })

  test('runs the browser test after it installs the browser', async () => {
    const run = commands(await read())
    expect(run).toContain('bun run test:browser')
    expect(run.indexOf('bunx playwright install --with-deps chromium')).toBeGreaterThan(-1)
    expect(run.indexOf('bunx playwright install --with-deps chromium')).toBeLessThan(run.indexOf('bun run test:browser'))
  })

  test('starts only for pull requests into main and by hand', async () => {
    expect((await read()).on).toEqual({ pull_request: { branches: ['main'] }, workflow_dispatch: null })
  })
})
