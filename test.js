// Runs the workflow logic on sample data with mocked Claude answers. Run: node test.js
const assert = require('assert');
const L = require('./logic');

const answer = (data, stop = 'end_turn') => ({ type: 'message', stop_reason: stop,
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(data) }] });
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok  ' + name); };

test('readClaude handles errors, refusals and schema failures', () => {
  assert.equal(L.readClaude({ type: 'error', error: { message: 'overloaded' } }).ok, false);
  assert.equal(L.readClaude(answer({}, 'refusal')).problem, 'Claude declined this request');
  assert.equal(L.readClaude(answer({}, 'schema_enforcement_failed')).ok, false);
  assert.equal(L.readClaude(answer({}, 'max_tokens')).problem, 'Answer was cut off');
  assert.deepEqual(L.readClaude(answer({ a: 1 })).data, { a: 1 });
});
test('claudeBody adds a PDF document block and structured output format', () => {
  const b = L.claudeBody({ model: 'claude-opus-5-6', system: 's', user: 'u', schema: { type: 'object' }, pdfBase64: 'QUJD' });
  assert.equal(b.messages[0].content[0].type, 'document');
  assert.equal(b.output_config.format.type, 'json_schema');
  assert.equal(b.fallbacks, 'default');
});

const WS = { NOW: '2026-12-23T12:00:00.000Z', HISTORY_TURNS: 20, BOOKING_LINK: 'https://cal.com/demo', HOLDING_REPLY: 'Thanks! A team member will reply shortly.',
  MAX_FOLLOW_UPS: 2, FOLLOW_UP_AFTER_HOURS: 20, FOLLOW_UP_TEXT: 'Any questions?', TEMPLATE_NAME: 'follow_up_1', TEMPLATE_LANGUAGE: 'en' };
const hook = { object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {
  contacts: [{ wa_id: '2348012345678', profile: { name: 'Tolu' } }],
  messages: [{ from: '2348012345678', id: 'wamid.1', timestamp: '1798027200', type: 'text', text: { body: 'How much is the 5kg blender?' } }] } }] }] };

test('Meta webhook payload becomes a message', () => {
  const [m] = L.parseWhatsApp(hook);
  assert.equal(m.name, 'Tolu');
  assert.equal(m.text, 'How much is the 5kg blender?');
  assert.equal(L.parseWhatsApp({ entry: [{ changes: [{ value: { statuses: [{}] } }] }] }).length, 0);
});
test('history alternates roles and the new message joins a trailing user turn', () => {
  const msgs = L.historyToMessages([{ role: 'assistant', text: 'hi' }, { role: 'user', text: 'a' }, { role: 'user', text: 'b' },
    { role: 'assistant', text: 'c' }, { role: 'user', text: 'd' }]);
  assert.deepEqual(msgs.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.equal(msgs[0].content, 'a\nb');
  const b = L.claudeBody({ model: 'm', system: 's', user: 'e', schema: {}, history: msgs });
  assert.deepEqual(b.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.deepEqual(b.messages[2].content.map((c) => c.text), ['d', 'e']);
});
const msg = L.parseWhatsApp(hook)[0];
const ai = { reply: 'The 5kg blender is 45,000 NGN.', stage: 'Contacted', customer_name: null, interest: '5kg blender', budget: null,
  order_items: [], delivery_address: null, wants_human: false, handoff_reason: null, book_call: true };
test('assistant reply updates the lead and adds the booking link', () => {
  const p = L.planReply(msg, null, L.readClaude(answer(ai)), WS);
  assert.equal(p.row.stage, 'Contacted');
  assert.match(p.reply, /cal\.com\/demo/);
  assert.equal(JSON.parse(p.row.history).length, 2);
  assert.equal(p.alert, null);
});
test('stages never move backwards and handoffs alert the team', () => {
  const lead = { stage: 'Qualified', history: '[]', name: 'Tolu' };
  const p = L.planReply(msg, lead, L.readClaude(answer(Object.assign({}, ai, { stage: 'Contacted', wants_human: true, handoff_reason: 'Refund' }))), WS);
  assert.equal(p.row.stage, 'Qualified');
  assert.equal(p.row.human_takeover, true);
  assert.match(p.alert.body, /Refund/);
});
test('a failed answer sends the holding reply and hands over', () => {
  const p = L.planReply(msg, null, L.readClaude({ type: 'error', error: { message: 'overloaded' } }), WS);
  assert.equal(p.reply, WS.HOLDING_REPLY);
  assert.equal(p.row.human_takeover, true);
});
test('follow-ups use free text inside 24 hours and a template after', () => {
  const rows = [
    { phone: '1', name: 'Ann Lee', stage: 'Contacted', last_customer_at: '2026-12-22T14:00:00Z', last_reply_at: '2026-12-22T14:01:00Z', followups_sent: 0 },
    { phone: '2', name: 'Bo', stage: 'Qualified', last_customer_at: '2026-12-20T10:00:00Z', last_reply_at: '2026-12-20T10:01:00Z', followups_sent: 1 },
    { phone: '3', stage: 'Won', last_customer_at: '2026-12-20T10:00:00Z', last_reply_at: '2026-12-20T10:01:00Z' },
    { phone: '4', stage: 'Contacted', last_customer_at: '2026-12-20T10:00:00Z', last_reply_at: '2026-12-20T10:01:00Z', followups_sent: 2 },
    { phone: '5', stage: 'Contacted', last_customer_at: '2026-12-23T09:00:00Z', last_reply_at: '2026-12-23T09:01:00Z' },
  ];
  const f = L.pickFollowUps(rows, WS);
  assert.deepEqual(f.map((x) => x.phone), ['1', '2']);
  assert.equal(f[0].payload.type, 'text');
  assert.match(f[0].payload.text.body, /^Hi Ann/);
  assert.equal(f[1].payload.type, 'template');
  assert.equal(f[1].followups_sent, 2);
});

// Every schema must use additionalProperties: false on objects (required by structured outputs).
test('schemas follow structured-output rules', () => {
  const walk = (s, path) => {
    if (s.type === 'object' || (Array.isArray(s.type) && s.type.includes('object'))) {
      assert.equal(s.additionalProperties, false, path);
      assert.deepEqual(Object.keys(s.properties).sort(), s.required.slice().sort(), path);
      Object.entries(s.properties).forEach(([k, v]) => walk(v, path + '.' + k));
    }
    if (s.items) walk(s.items, path + '[]');
    assert.ok(!('nullable' in s), path);
  };
  walk(L.assistantSchema(), 'answer');
});

test('the workflow file is wired correctly, switched off and holds no saved credential', () => {
  const wf = require('./workflow.json');
  const names = new Set(wf.nodes.map((n) => n.name));
  assert.equal(names.size, wf.nodes.length, 'step names are unique');
  assert.equal(wf.active, false);
  for (const [from, outputs] of Object.entries(wf.connections)) {
    assert.ok(names.has(from), 'unknown step ' + from);
    for (const target of outputs.main.flat()) assert.ok(names.has(target.node), 'unknown step ' + target.node);
  }
  for (const n of wf.nodes) for (const c of Object.values(n.credentials || {})) assert.equal(c.id, null, n.name + ' carries a saved credential');
});

console.log('\n' + passed + ' tests passed');
