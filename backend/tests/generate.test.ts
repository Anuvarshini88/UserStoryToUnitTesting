import express from 'express'
import type { Server } from 'node:http'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { GroqClient } from '../src/llm/groqClient'
import { buildPrompt } from '../src/prompt'
import { generateRouter } from '../src/routes/generate'
import { GenerateRequestSchema } from '../src/schemas'

const request = {
  storyTitle: 'Sign in',
  acceptanceCriteria: 'A valid user can sign in',
  description: 'Existing description',
  additionalInfo: 'Existing details'
}

describe('summary validation and prompt', () => {
  it('accepts an optional string summary and rejects other types', () => {
    expect(GenerateRequestSchema.safeParse(request).success).toBe(true)
    expect(GenerateRequestSchema.safeParse({ ...request, summary: 'Overview' }).success).toBe(true)
    expect(GenerateRequestSchema.safeParse({ ...request, summary: 123 }).success).toBe(false)
  })

  it('includes a filled summary without changing existing prompt sections', () => {
    const prompt = buildPrompt({ ...request, summary: 'A short overview' })
    expect(prompt).toContain('Summary:\nA short overview')
    expect(prompt).toContain('Story Title: Sign in')
    expect(prompt).toContain('Acceptance Criteria:\nA valid user can sign in')
    expect(prompt).toContain('Description:\nExisting description')
    expect(prompt).toContain('Additional Information:\nExisting details')
  })

  it('leaves the prompt unchanged for missing, empty, or whitespace-only summaries', () => {
    const original = buildPrompt(request)
    expect(original).not.toContain('Summary:')
    expect(buildPrompt({ ...request, summary: '' })).toBe(original)
    expect(buildPrompt({ ...request, summary: '   ' })).toBe(original)
  })
})

describe('POST /api/generate-tests', () => {
  let server: Server
  let url: string

  beforeAll(async () => {
    const app = express()
    app.use(express.json())
    app.use('/api/generate-tests', generateRouter)
    server = app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve)
      server.once('error', reject)
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server did not start')
    url = `http://127.0.0.1:${address.port}/api/generate-tests`
  })

  afterEach(() => vi.restoreAllMocks())
  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  })

  it.each([
    ['filled', 'Focused overview', true],
    ['empty', '', false],
    ['missing', undefined, false]
  ])('passes the %s summary through validation to the prompt', async (_, summary, included) => {
    const generate = vi.spyOn(GroqClient.prototype, 'generateTests').mockResolvedValue({
      content: JSON.stringify({ cases: [], promptTokens: 0, completionTokens: 0 }),
      model: 'test-model',
      promptTokens: 3,
      completionTokens: 4
    })
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...request, summary })
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      cases: [], model: 'test-model', promptTokens: 3, completionTokens: 4
    })
    expect(generate).toHaveBeenCalledOnce()
    const prompt = generate.mock.calls[0][1]
    expect(prompt.includes('Summary:')).toBe(included)
    if (included) expect(prompt).toContain('Summary:\nFocused overview')
    expect(prompt).toContain('Description:\nExisting description')
  })

  it('continues to reject missing required fields and invalid summaries', async () => {
    const generate = vi.spyOn(GroqClient.prototype, 'generateTests')
    for (const body of [{ acceptanceCriteria: 'Required' }, { ...request, summary: 123 }]) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      expect(response.status).toBe(400)
      expect(await response.json()).toHaveProperty('error')
    }
    expect(generate).not.toHaveBeenCalled()
  })
})
