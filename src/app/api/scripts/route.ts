import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { generateAICompletion } from '@/lib/ai/provider';
import { WF13_SYSTEM_PROMPT, WORDS_PER_MINUTE } from '@/lib/wf13/stages';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    if (projectId) {
      const script = await queryOne(
        `SELECT * FROM video_scripts WHERE project_id = $1 AND user_id = $2`,
        [projectId, user.id]
      );
      const versions = script
        ? await query(
            `SELECT * FROM script_versions WHERE script_id = $1 AND user_id = $2 ORDER BY version_number DESC`,
            [script.id, user.id]
          )
        : { rows: [] };
      return NextResponse.json({ script, versions: versions.rows });
    }

    const scripts = await query(
      `SELECT s.*, p.project_name, p.package_code, c.channel_name
       FROM video_scripts s
       JOIN video_projects p ON p.id = s.project_id
       JOIN youtube_channels c ON c.id = p.channel_id
       WHERE s.user_id = $1
       ORDER BY s.updated_at DESC`,
      [user.id]
    );
    return NextResponse.json({ scripts: scripts.rows });
  });
}

export async function PATCH(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      scriptId?: string;
      action?: 'save' | 'approve' | 'rewrite';
      title?: string;
      markdown?: string;
      tone?: string;
      language?: string;
      change_note?: string;
      rewriteInstruction?: string;
      selectedText?: string;
    };

    if (!body.scriptId) return badRequest('scriptId is required');
    const existing = await queryOne<{
      id: string;
      project_id: string;
      title: string;
      markdown: string;
      current_version: number;
      tone: string;
      language: string;
    }>(`SELECT * FROM video_scripts WHERE id = $1 AND user_id = $2`, [
      body.scriptId,
      user.id,
    ]);
    if (!existing) return badRequest('Script not found');

    if (body.action === 'rewrite') {
      const targetText = body.selectedText || existing.markdown;
      const ai = await generateAICompletion({
        userId: user.id,
        projectId: existing.project_id,
        operation: 'SCRIPT_REWRITE',
        systemPrompt: WF13_SYSTEM_PROMPT,
        userPrompt: `Rewrite the following YouTube voiceover script/section.\nInstruction: ${
          body.rewriteInstruction || 'Improve clarity, pacing, and viewer engagement while keeping facts unchanged.'
        }\nTarget language: ${body.language || existing.language}\nTarget tone: ${
          body.tone || existing.tone
        }\nPreserve [S1], [S2]... scene markers and markdown headings if present.\n\n<text>\n${targetText}\n</text>`,
        maxTokens: 6000,
        temperature: 0.5,
      });
      return NextResponse.json({ rewritten: ai.text });
    }

    if (body.action === 'approve') {
      await execute(
        `UPDATE video_scripts SET approved = TRUE, updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [existing.id, user.id]
      );
      await execute(
        `UPDATE video_projects SET production_status = 'SCRIPT_APPROVED', updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [existing.project_id, user.id]
      );
      return NextResponse.json({ ok: true, approved: true });
    }

    const markdown = body.markdown ?? existing.markdown;
    const title = body.title ?? existing.title;
    const wordCount = markdown
      .replace(/^#.*$/gm, '')
      .replace(/\[S\d+\]/g, '')
      .split(/\s+/)
      .filter(Boolean).length;
    const estSeconds = Math.round((wordCount / WORDS_PER_MINUTE) * 60);
    const nextVer = existing.current_version + 1;

    await execute(
      `UPDATE video_scripts
       SET title = $2, markdown = $3, word_count = $4, estimated_seconds = $5,
           tone = COALESCE($6, tone), language = COALESCE($7, language),
           current_version = $8, updated_at = NOW()
       WHERE id = $1`,
      [
        existing.id,
        title,
        markdown,
        wordCount,
        estSeconds,
        body.tone ?? null,
        body.language ?? null,
        nextVer,
      ]
    );

    await execute(
      `INSERT INTO script_versions (user_id, script_id, version_number, title, markdown, word_count, change_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        user.id,
        existing.id,
        nextVer,
        title,
        markdown,
        wordCount,
        body.change_note || 'Manual script edit',
      ]
    );

    return NextResponse.json({
      ok: true,
      version: nextVer,
      word_count: wordCount,
      estimated_seconds: estSeconds,
    });
  });
}
