# WhatsApp AI Sales Assistant

Answers product questions on WhatsApp, collects orders, follows up on quiet chats and hands over to a person when needed.

Built by Divine Iweajunwa with **Claude Code** and **n8n**.

## How it works

Answers WhatsApp messages 24/7 from the catalogue and FAQs in **Settings**, qualifies the lead, recommends products, collects orders and offers a booking link.
- lead pipeline in the **WhatsApp leads** data table: New, Contacted, Qualified, Won, Lost (never moves backwards)
- complaints, refunds, payment problems or "talk to a person" set **human_takeover** and email the team; later messages in that chat go to the team, not the AI (set it back to false to hand the chat back)
- hourly follow-ups for chats that went quiet: free text inside 24 hours, an approved template after that, at most 2

## Flow

Pink steps start the workflow. Orange steps use AI.

```mermaid
flowchart TD
  n1(["WhatsApp messages"]):::trigger
  n2(["Run by hand"]):::trigger
  n3["Sample message"]
  n4(["Every hour, 9am to 7pm"]):::trigger
  n5(["Meta verification"]):::trigger
  n6["Settings"]
  n7["Create leads table"]
  n8["Read messages"]
  n9["Load leads"]
  n10["Prepare replies"]
  n11{"Team handling this chat?"}
  n12["Gmail: pass message to team"]
  n13["Claude: write the reply"]:::ai
  n14["Plan reply"]
  n15["WhatsApp: send reply"]
  n16["Lead row"]
  n17["Save lead"]
  n18{"Needs a person?"}
  n19["Gmail: hand over to team"]
  n20["Load leads for follow-up"]
  n21["Pick follow-ups"]
  n22["WhatsApp: send follow-up"]
  n23["Follow-up row"]
  n24["Update lead"]
  n25{"Token matches?"}
  n26["Answer Meta"]
  n27["Refuse"]
  n1 --> n6
  n1 --> n8
  n2 --> n3
  n3 --> n6
  n3 --> n8
  n4 --> n6
  n4 --> n20
  n6 --> n7
  n8 --> n9
  n9 --> n10
  n10 --> n11
  n11 -->|yes| n12
  n11 -->|no| n13
  n13 --> n14
  n14 --> n15
  n14 --> n16
  n14 --> n18
  n16 --> n17
  n18 -->|yes| n19
  n20 --> n21
  n21 --> n22
  n22 --> n23
  n23 --> n24
  n5 --> n25
  n25 -->|yes| n26
  n25 -->|no| n27
  classDef trigger fill:#fde8e4,stroke:#ea4b71,color:#1f1f1f
  classDef ai fill:#f6e7d8,stroke:#d97757,color:#1f1f1f
```

## Connections it needs

| Credential | n8n type | Used by |
| --- | --- | --- |
| Gmail (client account) | Gmail OAuth2 | Gmail: pass message to team, Gmail: hand over to team |
| Claude API key (x-api-key) | Header Auth | Claude: write the reply |
| Meta access token (Bearer) | Header Auth | WhatsApp: send reply, WhatsApp: send follow-up |

## Setup

1. Download [`workflow.json`](workflow.json).
2. In n8n, create a new workflow, open the **⋯** menu and choose **Import from file**.
3. Open each step that is missing a credential and choose your own.
4. Open the **Settings** step and replace the sample company details, ids and limits.
5. Use the **Run by hand** trigger to start it with a sample message.
6. Check the results, then switch the workflow on.

**What to prepare:** Header Auth for Claude (`x-api-key`) and for Meta (`Authorization: Bearer <token>`), Gmail OAuth2. Point the Meta webhook at /webhook/whatsapp-sales and change the verify token in **Token matches?**. **Run by hand** uses a sample message.

The workflow was built on n8n 2.50. It comes switched off, with sample company details and no saved credentials.

## Code and tests

| File | What is in it |
| --- | --- |
| [`workflow.json`](workflow.json) | The importable workflow (27 steps) |
| [`logic.js`](logic.js) | The functions inside the Code steps |
| [`test.js`](test.js) | 10 tests on fictional sample data, with mocked API answers |

```bash
npm test
```
