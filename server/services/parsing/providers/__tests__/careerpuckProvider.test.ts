import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CareerPuckProvider, decodeCareerPuckContent } from '../careerpuck.provider.ts';
import { DiagnosticStep } from '../../types.ts';

vi.mock('../../utils/safeFetch.ts', () => ({
  fetchPublicUrl: vi.fn(),
}));

vi.mock('../../ai/geminiExtractor.ts', () => ({
  extractWithGemini: vi.fn(),
  extractWithUrlContext: vi.fn(),
}));

import { fetchPublicUrl } from '../../utils/safeFetch.ts';
import { extractWithGemini } from '../../ai/geminiExtractor.ts';

describe('CareerPuckProvider', () => {
  const provider = new CareerPuckProvider();

  beforeEach(() => {
    vi.mocked(fetchPublicUrl).mockReset();
    vi.mocked(extractWithGemini).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('canHandle validates careerpuck atsInfo', () => {
    expect(
      provider.canHandle('https://app.careerpuck.com/job-board/thymecare/job/123', {
        type: 'careerpuck',
        board: 'thymecare',
        jobId: '123',
      })
    ).toBe(true);

    expect(
      provider.canHandle('https://app.careerpuck.com/job-board/thymecare', {
        type: 'careerpuck',
        board: 'thymecare',
      })
    ).toBe(false);

    expect(
      provider.canHandle('https://jobs.ashbyhq.com/thymecare/123', {
        type: 'ashby',
        board: 'thymecare',
        jobId: '123',
      })
    ).toBe(false);
  });

  it('decodes HTML5 entity-encoded CareerPuck content cleanly', () => {
    const encoded =
      '&lt;p style&equals;&quot;min-height&colon;1&period;5em&quot;&gt;&lt;strong&gt;OUR MISSION&lt;&sol;strong&gt;&lt;&sol;p&gt;' +
      '&lt;p&gt;We build connected oncology care&period; Compensation&colon; &dollar;195&comma;500 &ndash; &dollar;230&comma;000&period;&lt;&sol;p&gt;';
    const decoded = decodeCareerPuckContent(encoded);
    expect(decoded.html).toContain('<strong>OUR MISSION</strong>');
    expect(decoded.text).toContain('OUR MISSION');
    expect(decoded.text).toContain('$195,500');
    expect(decoded.text).toContain('$230,000');
  });

  it('extracts CareerPuck posting via Fast-Path without duplicating Remote or consuming AI quota', async () => {
    const longBody =
      'Lead strategic product initiatives across our care platform, partner with engineering and clinical leadership, ' +
      'define roadmaps using SQL and Python analytics, and deliver measurable patient outcomes across national health plans. ' +
      'Compensation range for this role is $195,500 - $230,000 annually plus equity and benefits.';
    const encodedContent = `&lt;p&gt;&lt;strong&gt;OUR MISSION&lt;&sol;strong&gt;&lt;&sol;p&gt;&lt;p&gt;${longBody}&lt;&sol;p&gt;`;

    vi.mocked(fetchPublicUrl).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          title: 'Principal Product Manager, Strategic Initiatives',
          content: encodedContent,
          location: 'Remote',
          team: 'Product',
          workType: 'FullTime',
          workplaceType: 'remote',
          salaryDescription: null,
          employerProfile: {
            name: 'Thyme Care',
            emailDomain: 'thymecare.com',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const checkAiQuota = vi.fn().mockResolvedValue(true);
    const steps: DiagnosticStep[] = [];
    const result = await provider.extract(
      'https://app.careerpuck.com/job-board/thymecare/job/ae170ba4-6f59-4423-895e-a798f5769bd9',
      {
        type: 'careerpuck',
        board: 'thymecare',
        jobId: 'ae170ba4-6f59-4423-895e-a798f5769bd9',
      },
      steps,
      { checkAiQuota }
    );

    expect(fetchPublicUrl).toHaveBeenCalledWith(
      'https://app.careerpuck.com/v1/public/job-boards/thymecare/jobs/ae170ba4-6f59-4423-895e-a798f5769bd9',
      expect.any(Object)
    );
    expect(result.tierUsed).toBe('ATS API (CareerPuck • Fast-Path)');
    expect(result.extractedData.company).toBe('Thyme Care');
    expect(result.extractedData.jobTitle).toBe('Principal Product Manager, Strategic Initiatives');
    expect(result.extractedData.location).toBe('Remote');
    expect(result.extractedData.salary).toBe('195.5k - 230k');
    expect(result.extractedData.salaryMin).toBe(195500);
    expect(result.extractedData.salaryMax).toBe(230000);
    expect(checkAiQuota).not.toHaveBeenCalled();
    expect(extractWithGemini).not.toHaveBeenCalled();
  });

  it('prefers salaryDescription when provided and handles raw HTML content', async () => {
    const rawHtml =
      '<p>Join our Engineering team to build scalable TypeScript and React systems for healthcare providers across the United States. ' +
      'You will own architecture, API design, and cross-functional delivery from ideation to production launch.</p>';

    vi.mocked(fetchPublicUrl).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          title: 'Staff Software Engineer',
          content: rawHtml,
          location: 'New York, NY',
          workType: 'FullTime',
          workplaceType: 'hybrid',
          salaryDescription: '$180,000 - $210,000 USD',
          departments: [{ name: 'Engineering' }],
          employerProfile: { name: 'Acme Health' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const steps: DiagnosticStep[] = [];
    const result = await provider.extract(
      'https://app.careerpuck.com/job-board/acme/job/abc',
      { type: 'careerpuck', board: 'acme', jobId: 'abc' },
      steps
    );

    expect(result.tierUsed).toBe('ATS API (CareerPuck • Fast-Path)');
    expect(result.extractedData.company).toBe('Acme Health');
    expect(result.extractedData.location).toBe('New York, NY (Hybrid)');
    expect(result.extractedData.salary).toBe('180k - 210k');
  });

  it('throws when CareerPuck API returns non-2xx status', async () => {
    vi.mocked(fetchPublicUrl).mockResolvedValueOnce(
      new Response('Not Found', { status: 404 })
    );

    const steps: DiagnosticStep[] = [];
    await expect(
      provider.extract(
        'https://app.careerpuck.com/job-board/thymecare/job/missing',
        { type: 'careerpuck', board: 'thymecare', jobId: 'missing' },
        steps
      )
    ).rejects.toThrow('CareerPuck API responded with HTTP 404');
  });
});
