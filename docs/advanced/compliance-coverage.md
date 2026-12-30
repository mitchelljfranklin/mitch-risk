# Compliance Coverage

Mitch‑Risk maps assessment questions to compliance framework controls, enabling organisations to demonstrate vendor due diligence against industry standards. This page details what's covered and how the mapping works.

## Frameworks Included

Four frameworks are seeded at installation, each with a complete out-of-the-box questionnaire — no manual setup required.

| Framework | Version | Controls | Category |
|---|---|---|---|
| **ISO 27001** | 2022 | 93 Annex A controls | Information security management |
| **SOC 2** | 2017 TSC (rev. 2022) | 51 Trust Services Criteria | Service organisation controls |
| **NIST CSF** | 2.0 | 129 subcategories (6 functions) | Cybersecurity framework |
| **Essential Eight** | 2024 | 55 controls (8 strategies, maturity levels 1–3) | Australian Signals Directorate |

Additional frameworks can be imported via CSV under **Frameworks → Import**. The CSV template includes `domain`, `code`, `title`, `guidance`, and optional `is_shared_responsibility` - mapping any compliance standard.

> The four seeded frameworks are starting points, not a closed list. You can import additional frameworks via CSV, create custom templates, duplicate and extend the built-in questionnaires, and map your own controls and questions.

## How Control Mapping Works

```
┌────────────┐     ┌───────────┐     ┌──────────────┐
│  Question  │────▶│ Question  │◀────│   Control     │
│  (in       │     │ Control   │     │   (in         │
│  template) │     │ (join)    │     │   framework)  │
└────────────┘     └───────────┘     └──────────────┘
```

Each question in a template can link to **multiple controls** across **multiple frameworks** simultaneously. When a vendor answers non-compliantly, the finding is tagged with all mapped control codes.

Example: A single question "Do you enforce MFA for administrative access?" might map to:
- **ISO 27001** A.8.5 - Secure authentication
- **SOC 2** CC6.1 - Logical and physical access controls
- **NIST CSF** PR.AA-01 - Identities and credentials
- **Essential Eight** E8.MF-01 - Multi-factor authentication (ML1)

## ISO 27001:2022 — Sample Control Coverage

All 93 Annex A controls from the 2022 revision are loaded. Below is a representative sample of controls commonly mapped to vendor assessment questions:

| Control | Title | Typical Question Topics |
|---|---|---|
| A.5.1 | Policies for information security | Security policy existence, review frequency, management approval |
| A.5.5 | Contact with authorities | Incident reporting procedures, regulatory contacts |
| A.5.7 | Threat intelligence | Threat monitoring, intelligence sources, feed integration |
| A.5.8 | Information security in project management | SDLC security gates, security requirements in projects |
| A.5.14 | Information transfer | Secure file transfer, email encryption, data exchange policies |
| A.5.17 | Authentication information | MFA, password policies, key management, credential rotation |
| A.5.24 | Information security incident management | Incident response plan, escalation procedures, post-mortem |
| A.5.29 | Information security during disruption | Business continuity plan, DR site, DR testing frequency |
| A.5.30 | ICT readiness for business continuity | RTO/RPO, backup testing, failover procedures |
| A.6.3 | Information security awareness and training | Security training program, phishing simulations, training frequency |
| A.7.2 | Physical entry | Physical access controls, badge systems, visitor management |
| A.7.4 | Physical security monitoring | CCTV, alarm systems, 24/7 monitoring |
| A.8.1 | User endpoint devices | MDM, endpoint encryption, device policies |
| A.8.3 | Information access restriction | RBAC, least privilege, access review cadence |
| A.8.5 | Secure authentication | SSO, MFA, passwordless, session management |
| A.8.7 | Protection against malware | Antivirus, EDR, malware detection, response procedures |
| A.8.8 | Management of technical vulnerabilities | Patching SLA, vulnerability scanning, CVE tracking |
| A.8.11 | Data masking | PII masking, test data anonymisation |
| A.8.12 | Data leakage prevention | DLP tools, data classification, egress monitoring |
| A.8.16 | Monitoring activities | Log aggregation, SIEM, alert thresholds |
| A.8.24 | Use of cryptography | Encryption at rest, encryption in transit, key management, algorithm selection |

## SOC 2 - Trust Services Criteria Coverage

All 51 criteria from the seeded **2017 TSC (rev. 2022)** framework are loaded across the Common Criteria and four additional trust services categories:

| Category | Mapped Controls | Focus |
|---|---|---|
| **Common Criteria** | CC1–CC9 (33 criteria) | Control environment, communication, risk assessment, monitoring, control activities, access, operations, change management, risk mitigation |
| **Availability** (A1) | A1.1–A1.3 (3) | Capacity, backups and recovery, recovery-plan testing |
| **Confidentiality** (C1) | C1.1–C1.2 (2) | Identification/protection and disposal of confidential information |
| **Processing Integrity** (PI1) | PI1.1–PI1.5 (5) | Inputs, processing, outputs, and storage integrity |
| **Privacy** (P) | P1–P8 (8) | Notice, choice/consent, collection, use/retention, access, disclosure, quality, monitoring |

## NIST CSF 2.0 - Function Coverage

All 129 subcategories across 6 functions (Govern, Identify, Protect, Detect, Respond, Recover) are seeded:

| Function | Subcategories | Key Controls Mapped |
|---|---|---|
| **Govern (GV)** | 30 | Security policy, risk appetite, roles and responsibilities, supply chain oversight |
| **Identify (ID)** | 22 | Asset management, risk assessment, vulnerability identification, business environment |
| **Protect (PR)** | 32 | Access control, awareness training, data security, maintenance, protective technology |
| **Detect (DE)** | 17 | Anomalies and events, continuous monitoring, detection processes |
| **Respond (RS)** | 17 | Response planning, communications, analysis, mitigation, improvements |
| **Recover (RC)** | 11 | Recovery planning, improvements, communications |

## Essential Eight - Strategy Coverage

All 55 controls across 8 mitigation strategies with Maturity Levels 1-3 (controls are tagged ML1, ML2, or ML3):

| Strategy | Purpose | Maturity Levels Assessed |
|---|---|---|
| Application control | Prevent unapproved/malicious programs | 1-3 |
| Patch applications | Close known vulnerabilities in apps | 1-3 |
| Configure Microsoft Office macros | Block macros from the internet | 1-3 |
| User application hardening | Block Flash, ads, Java on the internet | 1-3 |
| Restrict administrative privileges | Limit powerful accounts | 1-3 |
| Patch operating systems | Close known OS vulnerabilities | 1-3 |
| Multi-factor authentication | Protect against credential theft | 1-3 |
| Regular backups | Ensure data recovery | 1-3 |

## Custom Frameworks

Any compliance framework can be added via CSV import at **Frameworks → Import**. The CSV format is:

```csv
domain,code,title,guidance,is_shared_responsibility
A,5.1,Policies for information security,Information security policy and topic-specific policies shall be defined...,false
A,5.2,Information security roles and responsibilities,Information security roles and responsibilities shall be defined...,true
```

The import runs in a single database transaction - either all controls are created or none are. Opening a framework shows its description and a searchable list of controls grouped by domain with per-domain counts; users with `frameworks:edit` can also toggle shared responsibility from each row.

Frameworks can be deleted from the Frameworks list or via the API (`DELETE /api/v1/frameworks/{id}`). Deletion returns `409 Conflict` while any control is mapped to a template question; unmap those questions first. Once unmapped, deletion permanently removes the framework and all its controls. Responsibility actions for that framework name are reconciled against any remaining shared-control version; actions whose controls are no longer shared (or have no remaining framework version) are deleted with their attachments and stored evidence. Existing assessments and findings are not affected - the scoring engine handles missing control references gracefully. Requires `frameworks:delete` permission (Admin and Reviewer roles).

## Coverage Limitations

- **Mapping is template-driven** — the seeded questionnaires already map one question to every control, but for custom templates, question-to-control links must be configured by the admin building them. The platform doesn't auto-suggest or auto-map
- **Framework gap analysis** - the Control coverage gaps page (**Frameworks → Coverage gaps**) reports which controls have no questions mapped to them across all templates, with a coverage progress bar per framework coloured by the configured RAG thresholds. Use this to identify blind spots in your questionnaire design before sending assessments.
- **Assessment coverage depends on template quality** — if a template doesn't ask about a control, that control won't be assessed
- **Manual review is the primary mechanism** — unscorable question types (Free Text, File Upload) require reviewer judgment; the platform auto-scores only structured types (Yes/No, Multiple Choice, Numeric, etc.)
