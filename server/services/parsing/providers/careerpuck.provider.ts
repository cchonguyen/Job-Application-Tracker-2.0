import { slugToCompanyName } from '../../../../src/lib/companyName.ts';
import { extractSalaryFromTextOrJson } from '../../../../src/lib/salary.ts';
import { extractWithGemini } from '../ai/geminiExtractor.ts';
import { DiagnosticStep, ExtractedJobAttributes } from '../types.ts';
import { AtsProvider, AtsProviderOptions, AtsProviderResult } from './base.provider.ts';
import { UNKNOWN_COMPANY_METADATA } from '../unknowns.ts';
import { fetchPublicUrl } from '../utils/safeFetch.ts';
import { cleanHtmlDescription, decodeHtmlEntities } from '../utils/schemaOrgNormalizer.ts';
import { tryFastPathNormalize } from '../utils/fastPathNormalizer.ts';

export interface CareerPuckPostingData {
  permalink?: string;
  title?: string;
  content?: string;
  location?: string | null;
  office?: string | null;
  offices?: Array<{
    name?: string;
    location?: string | null;
  }>;
  team?: string | null;
  department?: string | null;
  departments?: Array<{
    name?: string;
  }>;
  workType?: string | null;
  workplaceType?: string | null;
  salaryDescription?: string | null;
  employerProfile?: {
    name?: string;
    emailDomain?: string;
  };
}

/**
 * Decodes CareerPuck's entity-encoded HTML content into both decoded HTML and clean plain text.
 */
export function decodeCareerPuckContent(rawContent?: string | null): { html: string; text: string } {
  if (!rawContent || typeof rawContent !== 'string') {
    return { html: '', text: '' };
  }
  const isEntityEncoded =
    rawContent.includes('&lt;') || (!rawContent.includes('<') && rawContent.includes('&'));
  const html = isEntityEncoded ? decodeHtmlEntities(rawContent) : rawContent;
  const text = cleanHtmlDescription(html);
  return { html, text };
}

function normalizeEmploymentType(workType?: string | null): string {
  if (!workType) return 'Full-time';
  const normalized = workType.trim().toLowerCase();
  if (normalized === 'fulltime' || normalized === 'full_time' || normalized === 'full-time') {
    return 'Full-time';
  }
  if (normalized === 'parttime' || normalized === 'part_time' || normalized === 'part-time') {
    return 'Part-time';
  }
  if (normalized === 'contract' || normalized === 'contractor') {
    return 'Contract';
  }
  if (normalized === 'intern' || normalized === 'internship') {
    return 'Internship';
  }
  return workType.trim();
}

export class CareerPuckProvider implements AtsProvider {
  readonly name = 'CareerPuck';

  canHandle(_url: string, atsInfo?: { type: string | null; board?: string; jobId?: string }): boolean {
    return atsInfo?.type === 'careerpuck' && !!atsInfo.board && !!atsInfo.jobId;
  }

  private async fetchApi(board: string, jobId: string): Promise<CareerPuckPostingData> {
    const apiUrl = `https://app.careerpuck.com/v1/public/job-boards/${encodeURIComponent(board)}/jobs/${encodeURIComponent(jobId)}`;
    const response = await fetchPublicUrl(apiUrl, {
      signal: AbortSignal.timeout(6000),
      headers: {
        Accept: 'application/json',
        'User-Agent': 'JobApplicationTracker/1.0',
      },
    });

    if (!response.ok) {
      throw new Error(`CareerPuck API responded with HTTP ${response.status}`);
    }

    return (await response.json()) as CareerPuckPostingData;
  }

  private formatLocation(data: CareerPuckPostingData): string {
    const base =
      data.location?.trim() ||
      data.office?.trim() ||
      data.offices
        ?.map((o) => o.name?.trim())
        .filter(Boolean)
        .join(', ') ||
      '';

    const workplace = data.workplaceType?.trim().toLowerCase();
    if (workplace === 'remote') {
      if (!base) return 'Remote';
      return /\bremote\b/i.test(base) ? base : `${base} (Remote)`;
    }
    if (workplace === 'hybrid') {
      if (!base) return 'Hybrid';
      return /\bhybrid\b/i.test(base) ? base : `${base} (Hybrid)`;
    }
    return base || 'Not listed';
  }

  private parseSalary(
    data: CareerPuckPostingData,
    decodedText: string
  ): {
    salary: string;
    salaryMin: number | null;
    salaryMax: number | null;
  } {
    if (data.salaryDescription) {
      const fromDesc = extractSalaryFromTextOrJson(data.salaryDescription);
      if (fromDesc.salary !== 'Not listed') {
        return fromDesc;
      }
    }
    return extractSalaryFromTextOrJson(decodedText);
  }

  private buildDeterministicFallback(
    companyHint: string,
    titleHint: string,
    location: string,
    decodedText: string,
    parsedSalary: { salary: string; salaryMin: number | null; salaryMax: number | null },
    department: string | undefined,
    employmentType: string
  ): ExtractedJobAttributes {
    const cleanDesc = decodedText.replace(/\s+/g, ' ').trim();
    const summary = cleanDesc
      ? cleanDesc.length > 450
        ? cleanDesc.slice(0, 450) + '...'
        : cleanDesc
      : `${companyHint} is recruiting for the role of ${titleHint}. Direct position fetched via the official CareerPuck job posting API.`;
    const isSr = /\b(sr|senior|lead|principal|staff|director|head|vp|manager)\b/i.test(titleHint);

    return {
      company: companyHint,
      jobTitle: titleHint,
      location,
      salary: parsedSalary.salary !== 'Not listed' ? parsedSalary.salary : 'Not listed (ATS API)',
      salaryMin: parsedSalary.salaryMin,
      salaryMax: parsedSalary.salaryMax,
      industry: 'Unknown',
      summary,
      companyMetadata: { ...UNKNOWN_COMPANY_METADATA },
      positionMetadata: {
        seniority: isSr ? 'Senior' : 'Mid-level',
        department: department || 'Unknown',
        employmentType,
        requiredSkills: [],
      },
    };
  }

  async extract(
    url: string,
    atsInfo: { type: string | null; board?: string; jobId?: string },
    diagnosticSteps: DiagnosticStep[],
    options?: AtsProviderOptions
  ): Promise<AtsProviderResult> {
    const board = atsInfo.board!;
    const jobId = atsInfo.jobId!;
    const start = Date.now();

    diagnosticSteps.push({
      tier: 'Tier 1 (ATS REST API)',
      name: 'Tier 1: CareerPuck REST API',
      status: 'pending',
    });

    const data = await this.fetchApi(board, jobId);
    const titleHint = data.title?.trim() || 'Job Opening';
    const companyHint = data.employerProfile?.name?.trim() || slugToCompanyName(board);
    const decoded = decodeCareerPuckContent(data.content);
    const location = this.formatLocation(data);
    const team = data.team?.trim() || undefined;
    const department =
      data.department?.trim() || data.departments?.[0]?.name?.trim() || team || undefined;
    const employmentType = normalizeEmploymentType(data.workType);
    const parsedSalary = this.parseSalary(data, decoded.text);

    diagnosticSteps[diagnosticSteps.length - 1].status = 'success';
    diagnosticSteps[diagnosticSteps.length - 1].durationMs = Date.now() - start;
    diagnosticSteps[diagnosticSteps.length - 1].details =
      'Successfully fetched structured JSON from CareerPuck public job-board API';

    const compactPayload = {
      title: data.title,
      company: companyHint,
      location,
      team,
      department,
      workType: data.workType,
      workplaceType: data.workplaceType,
      salaryDescription: data.salaryDescription,
      content: decoded.text,
    };

    // Fast-Path Normalizer (Tier 1.5)
    const fastPath = tryFastPathNormalize({
      company: companyHint,
      jobTitle: titleHint,
      location,
      descriptionHtml: decoded.html,
      descriptionText: decoded.text,
      department,
      team,
      employmentType,
      salary: parsedSalary.salary !== 'Not listed' ? parsedSalary.salary : undefined,
      salaryMin: parsedSalary.salaryMin,
      salaryMax: parsedSalary.salaryMax,
      rawPayload: compactPayload,
    });

    if (fastPath) {
      diagnosticSteps.push({
        tier: 'Tier 1.5 (Fast-Path Normalizer)',
        name: 'Strict Fast-Path Normalizer',
        status: 'success',
        details:
          'Structured ATS data satisfied high-confidence threshold. Extracted deterministically with 0 AI quota consumed.',
      });
      return {
        extractedData: fastPath,
        tierUsed: 'ATS API (CareerPuck • Fast-Path)',
      };
    }

    if (options?.checkAiQuota && !(await options.checkAiQuota())) {
      diagnosticSteps.push({
        tier: 'Tier 3 (AI Quota Check)',
        name: 'Daily AI Extraction Quota Limit',
        status: 'skipped',
        details: 'Daily AI extraction quota reached. Skipping Gemini normalization.',
      });
      return {
        extractedData: this.buildDeterministicFallback(
          companyHint,
          titleHint,
          location,
          decoded.text,
          parsedSalary,
          department,
          employmentType
        ),
        tierUsed: 'Direct ATS API (CareerPuck)',
      };
    }

    const geminiStart = Date.now();
    diagnosticSteps.push({
      tier: 'Tier 3 (Gemini Normalization)',
      name: 'Synthesize & Enrich ATS Payload',
      status: 'pending',
    });

    try {
      const structured = await extractWithGemini({
        url,
        sourceType: 'CAREERPUCK REST API',
        rawContent: JSON.stringify(compactPayload),
        companyHint,
        jobTitleHint: titleHint,
      });

      diagnosticSteps[diagnosticSteps.length - 1].status = 'success';
      diagnosticSteps[diagnosticSteps.length - 1].durationMs = Date.now() - geminiStart;
      diagnosticSteps[diagnosticSteps.length - 1].details = `Normalized attributes for ${structured.company} - ${structured.jobTitle}`;

      return {
        extractedData: structured,
        tierUsed: 'ATS API (CareerPuck)',
      };
    } catch (geminiErr: any) {
      diagnosticSteps[diagnosticSteps.length - 1].status = 'failed';
      diagnosticSteps[diagnosticSteps.length - 1].durationMs = Date.now() - geminiStart;
      diagnosticSteps[diagnosticSteps.length - 1].details = `Gemini call failed (${geminiErr.message}). Using direct ATS parsed fields.`;

      return {
        extractedData: this.buildDeterministicFallback(
          companyHint,
          titleHint,
          location,
          decoded.text,
          parsedSalary,
          department,
          employmentType
        ),
        tierUsed: 'Direct ATS API (CareerPuck)',
      };
    }
  }
}
