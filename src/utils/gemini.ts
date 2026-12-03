import { GoogleGenAI, Type } from '@google/genai';
import { JobApplication, MatchAnalysis, UserProfile } from '../types/career';
import { ParsedJobPosting, detectSourceFromText } from './matcher';

export interface GeminiClippedResult extends ParsedJobPosting {
  match: MatchAnalysis;
}

function getClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey: apiKey.trim() });
}

export async function testGeminiConnection(apiKey: string): Promise<{ ok: boolean; message: string }> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { ok: false, message: 'Masukkan API Key Gemini terlebih dahulu.' };
  }

  try {
    const ai = getClient(cleanKey);
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: 'Balas hanya dengan kata: OK',
    });
    if (response.text) {
      return { ok: true, message: 'Koneksi berhasil. Gemini Free Tier siap digunakan.' };
    }
    return { ok: false, message: 'Respon kosong dari Gemini API.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungi Gemini API.';
    return { ok: false, message: `Gagal terhubung: ${msg}` };
  }
}

export async function analyzeJobWithGemini(
  apiKey: string,
  rawText: string,
  profile: UserProfile
): Promise<GeminiClippedResult> {
  const ai = getClient(apiKey);
  const detectedSource = detectSourceFromText(rawText);

  const prompt = `Analisis teks lowongan kerja berikut dan bandingkan dengan profil kandidat.
Semua ringkasan dan saran harus ditulis dalam Bahasa Indonesia yang ringkas, profesional, dan objektif.

PROFIL KANDIDAT:
- Nama: ${profile.name || '-'}
- Target Posisi: ${profile.targetRole || '-'}
- Pendidikan: ${profile.education || '-'}
- Keahlian (Skills): ${profile.skillsText || '-'}
- Lokasi Diinginkan: ${profile.preferredLocation || '-'}
- Ringkasan Pengalaman: ${profile.experienceSummary || '-'}

TEKS LOWONGAN KERJA:
"""
${rawText.slice(0, 12000)}
"""

Instruksi:
1. Ekstrak nama perusahaan, posisi, lokasi, dan sumber jika tertulis (jika tidak jelas, gunakan "${detectedSource}").
2. Buat ringkasan lowongan 1-2 kalimat dalam Bahasa Indonesia.
3. Ekstrak 3-6 poin kualifikasi utama dan daftar skill teknis/non-teknis yang dibutuhkan (requiredSkills).
4. Hitung matchScore (0-100) secara jujur berdasarkan kecocokan keahlian, pengalaman, dan target posisi kandidat.
5. Pisahkan matchedSkills (skill yang dimiliki kandidat dan relevan dengan lowongan) serta missingSkills (skill yang diminta lowongan namun belum terlihat di profil kandidat).
6. Berikan aiAdvice (1-2 kalimat singkat tentang apa yang sebaiknya ditonjolkan di CV atau dipelajari sebelum melamar).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          company: { type: Type.STRING },
          position: { type: Type.STRING },
          source: { type: Type.STRING },
          location: { type: Type.STRING },
          summary: { type: Type.STRING },
          qualifications: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          requiredSkills: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          matchedSkills: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          missingSkills: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          matchScore: { type: Type.INTEGER },
          aiAdvice: { type: Type.STRING },
        },
        required: [
          'company',
          'position',
          'summary',
          'qualifications',
          'requiredSkills',
          'matchedSkills',
          'missingSkills',
          'matchScore',
          'aiAdvice',
        ],
      },
    },
  });

  const jsonStr = (response.text ?? '').trim();
  if (!jsonStr) {
    throw new Error('Gemini tidak mengembalikan hasil terstruktur.');
  }

  const parsed = JSON.parse(jsonStr) as {
    company?: string;
    position?: string;
    source?: string;
    location?: string;
    summary?: string;
    qualifications?: string[];
    requiredSkills?: string[];
    matchedSkills?: string[];
    missingSkills?: string[];
    matchScore?: number;
    aiAdvice?: string;
  };

  const score = Math.max(0, Math.min(100, Math.round(Number(parsed.matchScore) || 0)));

  return {
    company: parsed.company?.trim() || 'Perusahaan Tidak Diketahui',
    position: parsed.position?.trim() || 'Posisi Tidak Diketahui',
    source: parsed.source?.trim() || detectedSource,
    location: parsed.location?.trim() || 'Tidak disebutkan',
    summary: parsed.summary?.trim() || '',
    qualifications: Array.isArray(parsed.qualifications) ? parsed.qualifications.slice(0, 8) : [],
    requiredSkills: Array.isArray(parsed.requiredSkills) ? parsed.requiredSkills : [],
    match: {
      score,
      matchedSkills: Array.isArray(parsed.matchedSkills) ? parsed.matchedSkills : [],
      missingSkills: Array.isArray(parsed.missingSkills) ? parsed.missingSkills : [],
      method: 'gemini',
      aiAdvice: parsed.aiAdvice?.trim(),
    },
  };
}

export async function reanalyzeJobWithGemini(
  apiKey: string,
  job: JobApplication,
  profile: UserProfile
): Promise<MatchAnalysis> {
  const combinedText = [
    `Posisi: ${job.position}`,
    `Perusahaan: ${job.company}`,
    `Lokasi: ${job.location || '-'}`,
    `Keahlian Dibutuhkan: ${job.requiredSkills.join(', ')}`,
    `Kualifikasi: ${job.qualifications.join('; ')}`,
    `Deskripsi: ${job.rawDescription || job.summary}`,
  ].join('\n');

  const result = await analyzeJobWithGemini(apiKey, combinedText, profile);
  return result.match;
}
