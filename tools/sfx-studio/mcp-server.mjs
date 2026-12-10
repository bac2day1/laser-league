// Self-contained, Credit-Guarded Sound Studio MCP Server (stdio JSON-RPC 2.0, zero npm deps!)
// Connects Copilot / VS Code directly to your Sound Studio shopping list, local library, AND ElevenLabs —
// while ENFORCING explicit credit cost disclosure & confirmation before spending a single credit.
import readline from 'node:readline';
import {
  listProjects, loadProject, saveProject, createProject,
  readLedger, scanLibrary, exportApprovedProject,
} from './lib/store.mjs';
import {
  hasApiKey, estimateBatchCost, checkSubscription, generateSoundEffect,
  searchSharedLibrary, saveSharedLibrarySound,
} from './lib/elevenlabs.mjs';

const SERVER_INFO = { name: 'sfx-studio-elevenlabs', version: '1.0.0' };
const PROTOCOL_VERSION = '2024-11-05';

const TOOLS = [
  {
    name: 'sfx_list_projects',
    description: 'List all game SFX projects (e.g., laser-league, game1-starter) and their approval progress. Costs 0 credits.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'sfx_get_shopping_list',
    description: 'Get the prioritized, categorized SFX shopping list for a game project, including why each sound matters, layering recipes, curated prompts, candidates, and approvals. Costs 0 credits.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'string', description: 'Project ID (default: laser-league)' },
        priority: { type: 'string', enum: ['ALL', 'P1', 'P2', 'P3'], description: 'Optional priority filter' },
        category: { type: 'string', description: 'Optional category filter' },
      },
    },
  },
  {
    name: 'sfx_search_library',
    description: 'Search already-owned local imported pro SFX and previously generated ElevenLabs clips across all projects. Always 0 credits.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keywords or tags to match' },
        source: { type: 'string', enum: ['all', 'imports', 'generated'], description: 'Filter by source' },
      },
    },
  },
  {
    name: 'sfx_search_elevenlabs_library',
    description: 'Search ElevenLabs existing public Sound Effects Library by keyword, ranked by community downloads/featured quality and duration match. Always 0 credits.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search terms (e.g. "stadium crowd goal roar", "futuristic laser disc whoosh")' },
        max_duration: { type: 'number', description: 'Preferred max duration in seconds (default 8)' },
        limit: { type: 'number', description: 'Number of top matches to return (1-20, default 5)' },
      },
      required: ['query'],
    },
  },
  {
    name: 'sfx_save_elevenlabs_library_sound',
    description: 'Download an existing sound from the ElevenLabs public SFX library into the local studio library and attach it to a project slot for auditioning/approval. Always 0 credits.',
    inputSchema: {
      type: 'object',
      properties: {
        generation_id: { type: 'string' },
        preview_url: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        duration_seconds: { type: ['number', 'null'] },
        purchased_count: { type: 'number' },
        project_id: { type: 'string' },
        slot_id: { type: 'string' },
      },
      required: ['generation_id'],
    },
  },
  {
    name: 'sfx_credit_status',
    description: 'Check ElevenLabs API key readiness, free read-only subscription balance (if key permits), session spend, lifetime spend, and budget cap. Always 0 credits.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'sfx_estimate_cost',
    description: 'Calculate exact ElevenLabs credits and estimated USD cost for one or more clips BEFORE generating. Always call this and show the user the cost before calling sfx_generate_elevenlabs.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'List of planned clips with durationSeconds (0.5–30s, or null for auto=200 credits)',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              durationSeconds: { type: ['number', 'null'] },
            },
          },
        },
        plan: { type: 'string', enum: ['free', 'starter', 'creator', 'pro'] },
      },
      required: ['items'],
    },
  },
  {
    name: 'sfx_generate_elevenlabs',
    description: 'Generate a custom SFX clip with ElevenLabs, save it permanently to the local library, attach it to a project slot, and log exact billed credits. SPENDS CREDITS: MUST set user_confirmed=true ONLY after telling the user the exact credit cost and getting their go-ahead.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'string', description: 'Project ID (e.g. laser-league)' },
        slot_id: { type: 'string', description: 'Slot ID on the shopping list (e.g. crowd_roar)' },
        preset_id: { type: 'string', description: 'Optional preset ID to use instead of custom prompt' },
        prompt: { type: 'string', description: 'Sound effect description (optional if preset_id is supplied)' },
        duration_seconds: { type: 'number', description: 'Clip duration in seconds (0.5 to 30; 40 credits/sec)' },
        prompt_influence: { type: 'number', description: '0.0 to 1.0 (default 0.55)' },
        loop: { type: 'boolean', description: 'Seamless loop flag' },
        label: { type: 'string', description: 'Human-friendly candidate label' },
        user_confirmed: { type: 'boolean', description: 'REQUIRED true ONLY after user explicitly approved spending these credits' },
        allow_over_cap: { type: 'boolean', description: 'Optional override if exceeding session budget cap' },
      },
      required: ['user_confirmed'],
    },
  },
  {
    name: 'sfx_approve_slot',
    description: 'Approve a specific candidate file (or multi-layer combo) as the winning sound for a slot. Costs 0 credits.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'string' },
        slot_id: { type: 'string' },
        candidate_id: { type: 'string' },
      },
      required: ['project_id', 'slot_id', 'candidate_id'],
    },
  },
  {
    name: 'sfx_create_project',
    description: 'Create a new reusable SFX shopping-list project for another game (e.g. game1). Costs 0 credits.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        vibe: { type: 'string' },
        export_dir: { type: 'string' },
        clone_from: { type: 'string', description: 'Optional existing project ID to copy slots from (e.g. game1-starter)' },
      },
      required: ['id', 'name'],
    },
  },
  {
    name: 'sfx_export_pack',
    description: 'Export ONLY approved sounds and sfx-manifest.json into the project export folder (never touches music). Costs 0 credits.',
    inputSchema: {
      type: 'object',
      properties: { project_id: { type: 'string' } },
      required: ['project_id'],
    },
  },
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'sfx_list_projects':
      return { projects: listProjects() };

    case 'sfx_get_shopping_list': {
      const proj = loadProject(args.project_id || 'laser-league');
      if (!proj) throw new Error(`Project "${args.project_id || 'laser-league'}" not found.`);
      let slots = proj.slots || [];
      if (args.priority && args.priority !== 'ALL') slots = slots.filter((s) => s.priority === args.priority);
      if (args.category) slots = slots.filter((s) => s.category === args.category);
      return {
        project: { id: proj.id, name: proj.name, vibe: proj.vibe, exportDir: proj.exportDir },
        summary: {
          total: (proj.slots || []).length,
          approved: (proj.slots || []).filter((s) => s.approved).length,
          showing: slots.length,
        },
        slots: slots.map((s) => ({
          id: s.id,
          name: s.name,
          priority: s.priority,
          category: s.category,
          gameKey: s.gameKey,
          why: s.why,
          combineWith: s.combineWith,
          recommendedDuration: s.recommendedDuration,
          estimatedSingleTakeCredits: Math.round((s.recommendedDuration || 1) * 40),
          loop: !!s.loop,
          approved: s.approved ? { type: s.approved.type, label: s.approved.label, file: s.approved.file || null } : null,
          candidateCount: (s.candidates || []).length,
          candidates: (s.candidates || []).map((c) => ({ id: c.id, label: c.label, source: c.source, duration: c.duration, credits: c.credits, favorite: !!c.favorite })),
          presets: (s.presets || []).map((p) => ({ id: p.id, label: p.label, style: p.style, duration: p.duration, credits: Math.round((p.duration || 1) * 40) })),
        })),
      };
    }

    case 'sfx_search_library':
      return { items: scanLibrary({ query: args.query || '', source: args.source || 'all' }) };

    case 'sfx_search_elevenlabs_library':
      return await searchSharedLibrary({
        query: args.query || '',
        maxDuration: args.max_duration ?? 8,
        limit: args.limit ?? 5,
      });

    case 'sfx_save_elevenlabs_library_sound': {
      const saved = await saveSharedLibrarySound({
        generationId: args.generation_id,
        previewUrl: args.preview_url,
        title: args.title,
        description: args.description,
        durationSeconds: args.duration_seconds ?? null,
        purchasedCount: args.purchased_count ?? 0,
        projectId: args.project_id || null,
        slotId: args.slot_id || null,
      });
      if (args.project_id && args.slot_id) {
        const proj = loadProject(args.project_id);
        const slot = proj?.slots.find((s) => s.id === args.slot_id);
        if (slot && !slot.candidates.some((c) => c.generationId === saved.generationId || c.file === saved.file)) {
          slot.candidates.unshift({
            id: saved.id,
            generationId: saved.generationId,
            label: saved.label,
            file: saved.file,
            url: saved.url,
            source: 'elevenlabs-library',
            duration: saved.durationSeconds,
            purchasedCount: saved.purchasedCount,
            credits: 0,
            prompt: saved.prompt,
            favorite: false,
            addedAt: saved.createdAt,
          });
          saveProject(proj);
        }
      }
      return { saved, creditsSpent: 0 };
    }

    case 'sfx_credit_status':
      return { hasApiKey: hasApiKey(), subscription: await checkSubscription(), ledger: readLedger() };

    case 'sfx_estimate_cost':
      return estimateBatchCost(args.items || [], args.plan || null);

    case 'sfx_generate_elevenlabs': {
      const proj = args.project_id ? loadProject(args.project_id) : null;
      const slot = proj && args.slot_id ? proj.slots.find((s) => s.id === args.slot_id) : null;
      const preset = slot && args.preset_id ? (slot.presets || []).find((p) => p.id === args.preset_id) : null;
      const prompt = args.prompt || preset?.prompt;
      const duration = args.duration_seconds ?? preset?.duration ?? slot?.recommendedDuration ?? 1.0;
      const influence = args.prompt_influence ?? preset?.influence ?? 0.55;
      const loop = args.loop ?? preset?.loop ?? slot?.loop ?? false;
      const label = args.label || preset?.label || `${slot?.name || 'Custom SFX'}`;
      if (!args.user_confirmed) {
        return {
          blocked: true,
          reason: 'CONFIRMATION_REQUIRED — tell the user the exact credit cost below and ask for confirmation before calling with user_confirmed=true.',
          estimate: estimateBatchCost([{ label, durationSeconds: duration }]),
          plannedPrompt: prompt,
        };
      }
      const out = await generateSoundEffect({
        text: prompt,
        durationSeconds: duration,
        promptInfluence: influence,
        loop,
        projectId: proj?.id || args.project_id || null,
        slotId: slot?.id || args.slot_id || null,
        presetId: preset?.id || args.preset_id || null,
        label,
        confirmed: true,
        allowOverCap: Boolean(args.allow_over_cap),
      });
      if (proj && slot) {
        slot.candidates.unshift({
          id: out.item.id,
          label: out.item.label,
          file: out.item.file,
          url: out.item.url,
          source: 'elevenlabs',
          duration: out.item.durationSeconds,
          credits: out.item.billedCredits,
          prompt: out.item.prompt,
          favorite: false,
          addedAt: out.item.createdAt,
        });
        saveProject(proj);
      }
      return { generated: out.item, billedCredits: out.spendEntry.billedCredits, sessionCredits: out.ledger.sessionCredits };
    }

    case 'sfx_approve_slot': {
      const proj = loadProject(args.project_id);
      if (!proj) throw new Error(`Project "${args.project_id}" not found.`);
      const slot = proj.slots.find((s) => s.id === args.slot_id);
      if (!slot) throw new Error(`Slot "${args.slot_id}" not found.`);
      const cand = slot.candidates.find((c) => c.id === args.candidate_id);
      if (!cand) throw new Error(`Candidate "${args.candidate_id}" not found.`);
      slot.approved = {
        type: 'single',
        candidateId: cand.id,
        file: cand.file,
        url: cand.url,
        label: cand.label,
        gain: 1,
        approvedAt: new Date().toISOString(),
      };
      saveProject(proj);
      return { ok: true, slotId: slot.id, approved: slot.approved };
    }

    case 'sfx_create_project':
      return { project: createProject({ id: args.id, name: args.name, vibe: args.vibe, exportDir: args.export_dir, cloneFrom: args.clone_from }) };

    case 'sfx_export_pack':
      return exportApprovedProject(args.project_id);

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try { req = JSON.parse(trimmed); } catch { return; }
  const { id, method, params } = req;
  if (id === undefined && method?.startsWith('notifications/')) return;
  try {
    if (method === 'initialize') {
      return send({ jsonrpc: '2.0', id, result: { protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: SERVER_INFO } });
    }
    if (method === 'ping') {
      return send({ jsonrpc: '2.0', id, result: {} });
    }
    if (method === 'tools/list') {
      return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    }
    if (method === 'tools/call') {
      const out = await handleToolCall(params?.name, params?.arguments || {});
      return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] } });
    }
    return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (err) {
    return send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: String(err?.message || err) }] } });
  }
});
