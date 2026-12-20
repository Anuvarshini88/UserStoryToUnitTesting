// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { fetchStoryById, generateTests } from './api'

vi.mock('./api', () => ({
  fetchStoryById: vi.fn(),
  generateTests: vi.fn()
}))

const result = {
  cases: [{
    id: 'TC-001',
    title: 'Sign in successfully',
    steps: ['Enter valid credentials'],
    expectedResult: 'User signs in',
    category: 'Positive'
  }],
  promptTokens: 0,
  completionTokens: 0
}

beforeEach(() => {
  vi.mocked(generateTests).mockResolvedValue(result)
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('story form summary', () => {
  it('places an optional summary between title and description and submits it', async () => {
    render(<App />)
    const title = screen.getByLabelText(/Story Title/)
    const summary = screen.getByLabelText('Summary') as HTMLInputElement
    const description = screen.getByLabelText('Description')
    expect(title.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary.required).toBe(false)
    expect(summary.placeholder).toBe('Short summary of the story (optional)...')

    fireEvent.change(title, { target: { value: 'Sign in' } })
    fireEvent.change(summary, { target: { value: 'Focused overview' } })
    fireEvent.change(screen.getByLabelText(/Acceptance Criteria/), { target: { value: 'Valid user can sign in' } })
    fireEvent.click(screen.getByRole('button', { name: /Generate Test Cases/ }))

    await waitFor(() => expect(generateTests).toHaveBeenCalledWith({
      storyTitle: 'Sign in',
      summary: 'Focused overview',
      acceptanceCriteria: 'Valid user can sign in',
      description: '',
      additionalInfo: ''
    }))
    expect(await screen.findByText('Sign in successfully')).toBeTruthy()
    fireEvent.click(screen.getByText('TC-001'))
    expect(screen.getByText('Enter valid credentials')).toBeTruthy()
  })

  it('still submits with an empty summary', async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/Story Title/), { target: { value: 'Sign in' } })
    fireEvent.change(screen.getByLabelText(/Acceptance Criteria/), { target: { value: 'Valid user can sign in' } })
    fireEvent.click(screen.getByRole('button', { name: /Generate Test Cases/ }))

    await waitFor(() => expect(generateTests).toHaveBeenCalledWith(expect.objectContaining({ summary: '' })))
    expect(await screen.findByText('Sign in successfully')).toBeTruthy()
  })

  it('continues to fetch Jira stories and clears a previous summary', async () => {
    vi.mocked(fetchStoryById).mockResolvedValue({
      storyId: 'GEN-11',
      storyTitle: 'Fetched title',
      description: 'Fetched description',
      acceptanceCriteria: 'Fetched criteria',
      additionalInfo: 'Fetched details'
    })
    render(<App />)
    fireEvent.change(screen.getByLabelText('Summary'), { target: { value: 'Previous story' } })
    fireEvent.change(screen.getByLabelText('Story ID'), { target: { value: 'GEN-11' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

    expect(await screen.findByText('Loaded GEN-11')).toBeTruthy()
    expect(fetchStoryById).toHaveBeenCalledWith('GEN-11')
    expect((screen.getByLabelText('Summary') as HTMLInputElement).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: /Generate Test Cases/ }))
    await waitFor(() => expect(generateTests).toHaveBeenCalledWith({
      storyTitle: 'Fetched title',
      summary: '',
      description: 'Fetched description',
      acceptanceCriteria: 'Fetched criteria',
      additionalInfo: 'Fetched details'
    }))
    expect(await screen.findByText('Sign in successfully')).toBeTruthy()
  })
})
