import type { QuestionType, RiskWeight } from "../generated/prisma/client";

export type StarterQuestionSeed = {
  text: string;
  type: QuestionType;
  riskWeight: RiskWeight;
  options?: string[];
  controlIndex: number;
};

export type StarterTemplateDefinition = {
  id: string;
  name: string;
  description: string;
  frameworkName: string;
  frameworkVersion: string;
  questions: StarterQuestionSeed[];
};

export const starterTemplateDefinitions: StarterTemplateDefinition[] = [
  {
    id: "starter-iso-27001",
    name: "ISO 27001 Starter",
    description:
      "Starter questionnaire covering ~18 Annex A controls across all four themes.",
    frameworkName: "ISO 27001",
    frameworkVersion: "2022",
    questions: [
      {
        text: "Do you maintain an inventory of all information assets?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 0,
      },
      {
        text: "Is information classified and labelled by sensitivity?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 8,
      },
      {
        text: "Are access rights reviewed at least quarterly?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 14,
      },
      {
        text: "Do you enforce MFA for all remote and privileged access?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 4,
      },
      {
        text: "How often are vulnerability scans performed?",
        type: "COMBOBOX",
        options: ["Daily", "Weekly", "Monthly", "Quarterly", "Never"],
        riskWeight: "HIGH" as const,
        controlIndex: 7,
      },
      {
        text: "Do you have a documented incident response plan?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 1,
      },
      {
        text: "Which backup strategy do you use?",
        type: "COMBOBOX",
        options: [
          "Off-site daily",
          "Off-site weekly",
          "Cloud based",
          "Local only",
          "None",
        ],
        riskWeight: "HIGH" as const,
        controlIndex: 12,
      },
      {
        text: "How do you encrypt data at rest? (select all that apply)",
        type: "MULTI_SELECT",
        options: [
          "Full disk encryption",
          "Database encryption",
          "Application-level encryption",
          "Field-level encryption",
          "Not encrypted",
        ],
        riskWeight: "CRITICAL" as const,
        controlIndex: 15,
      },
      {
        text: "Rate your patch management maturity (1 = ad‑hoc, 5 = fully automated)",
        type: "RATING",
        riskWeight: "MEDIUM" as const,
        controlIndex: 6,
      },
      {
        text: "Do you perform background checks on employees before hire?",
        type: "YES_NO",
        riskWeight: "MEDIUM" as const,
        controlIndex: 9,
      },
      {
        text: "What measures protect physical access to your data centres?",
        type: "FREE_TEXT",
        riskWeight: "HIGH" as const,
        controlIndex: 12,
      },
      {
        text: "Are development, test, and production environments separated?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 16,
      },
      {
        text: "Do you conduct penetration tests annually?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 5,
      },
      {
        text: "Which cloud services do you use? (select all that apply)",
        type: "MULTI_SELECT",
        options: ["AWS", "Azure", "GCP", "Private cloud", "On‑premise only"],
        riskWeight: "MEDIUM" as const,
        controlIndex: 17,
      },
      {
        text: "Describe your encryption key management process",
        type: "FREE_TEXT",
        riskWeight: "HIGH" as const,
        controlIndex: 15,
      },
      {
        text: "When was your last independent security review?",
        type: "DATE",
        riskWeight: "MEDIUM" as const,
        controlIndex: 3,
      },
      {
        text: "Are all employees required to complete annual security awareness training?",
        type: "YES_NO",
        riskWeight: "MEDIUM" as const,
        controlIndex: 10,
      },
      {
        text: "What is your target RTO for critical systems (hours)?",
        type: "NUMERIC",
        riskWeight: "HIGH" as const,
        controlIndex: 11,
      },
    ],
  },
  {
    id: "starter-soc-2",
    name: "SOC 2 Starter",
    description:
      "Starter questionnaire covering ~14 SOC 2 Trust Services Criteria.",
    frameworkName: "SOC 2",
    frameworkVersion: "2017 TSC (rev. 2022)",
    questions: [
      {
        text: "Is a formal risk assessment performed at least annually?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 8,
      },
      {
        text: "Are logical access controls reviewed quarterly?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 0,
      },
      {
        text: "Do you restrict access based on least privilege?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 2,
      },
      {
        text: "Are system changes authorised, tested, and approved before deployment?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 6,
      },
      {
        text: "Do you monitor systems for security anomalies 24×7?",
        type: "COMBOBOX",
        options: ["24×7 SOC", "Business hours only", "Automated only", "None"],
        riskWeight: "HIGH" as const,
        controlIndex: 4,
      },
      {
        text: "Is an incident response plan documented and tested annually?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 5,
      },
      {
        text: "Which of the following do you provide to customers? (select all)",
        type: "MULTI_SELECT",
        options: [
          "SOC 2 Type II report",
          "Penetration test summary",
          "Vulnerability scan results",
          "BCP / DR plan",
          "None",
        ],
        riskWeight: "MEDIUM" as const,
        controlIndex: 7,
      },
      {
        text: "Rate your vendor due‑diligence process (1 = informal, 5 = automated)",
        type: "RATING",
        riskWeight: "MEDIUM" as const,
        controlIndex: 3,
      },
      {
        text: "How are confidentiality commitments tracked and enforced?",
        type: "FREE_TEXT",
        riskWeight: "HIGH" as const,
        controlIndex: 10,
      },
      {
        text: "Is system capacity monitored and forecasted?",
        type: "YES_NO",
        riskWeight: "MEDIUM" as const,
        controlIndex: 1,
      },
      {
        text: "Are encryption keys rotated on a defined schedule?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 9,
      },
      {
        text: "Describe your change management process for production systems",
        type: "FREE_TEXT",
        riskWeight: "HIGH" as const,
        controlIndex: 6,
      },
      {
        text: "When did you last test your disaster recovery plan?",
        type: "DATE",
        riskWeight: "MEDIUM" as const,
        controlIndex: 11,
      },
      {
        text: "What is the maximum acceptable downtime (hours)?",
        type: "NUMERIC",
        riskWeight: "HIGH" as const,
        controlIndex: 13,
      },
    ],
  },
  {
    id: "starter-nist-csf",
    name: "NIST CSF 2.0 Starter",
    description:
      "Starter questionnaire covering ~20 NIST CSF 2.0 subcategories across all six functions.",
    frameworkName: "NIST CSF",
    frameworkVersion: "2.0",
    questions: [
      {
        text: "Is your cybersecurity risk management program aligned with organizational strategy?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 0,
      },
      {
        text: "Do you maintain a current inventory of all hardware and software assets?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 1,
      },
      {
        text: "Are legal, regulatory, and contractual cybersecurity requirements documented?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 2,
      },
      {
        text: "Is multi-factor authentication enforced for all remote and privileged access?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 5,
      },
      {
        text: "How often are vulnerability scans performed on your environment?",
        type: "COMBOBOX",
        options: [
          "Continuous",
          "Daily",
          "Weekly",
          "Monthly",
          "Quarterly",
          "Never",
        ],
        riskWeight: "HIGH" as const,
        controlIndex: 7,
      },
      {
        text: "Do you have a documented and tested incident response plan?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 9,
      },
      {
        text: "Are cybersecurity requirements included in supplier and third-party agreements?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 23,
      },
      {
        text: "Which data protection measures do you have in place? (select all that apply)",
        type: "MULTI_SELECT",
        options: [
          "Encryption at rest",
          "Encryption in transit",
          "Data loss prevention",
          "Access controls",
          "Classification and labelling",
          "None",
        ],
        riskWeight: "CRITICAL" as const,
        controlIndex: 24,
      },
      {
        text: "Rate your cybersecurity awareness training program (1 = ad‑hoc, 5 = continuous)",
        type: "RATING",
        riskWeight: "MEDIUM" as const,
        controlIndex: 25,
      },
      {
        text: "Do you conduct background checks on personnel with privileged access?",
        type: "YES_NO",
        riskWeight: "MEDIUM" as const,
        controlIndex: 15,
      },
      {
        text: "Describe your approach to supply chain cybersecurity risk management",
        type: "FREE_TEXT",
        riskWeight: "HIGH" as const,
        controlIndex: 22,
      },
      {
        text: "Are development, test, and production environments separated?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 26,
      },
      {
        text: "Do you maintain and test data backups on a regular schedule?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 3,
      },
      {
        text: "Which security monitoring capabilities do you operate? (select all)",
        type: "MULTI_SELECT",
        options: [
          "Network monitoring",
          "Endpoint detection",
          "SIEM/SOAR",
          "User behaviour analytics",
          "File integrity monitoring",
          "None",
        ],
        riskWeight: "HIGH" as const,
        controlIndex: 4,
      },
      {
        text: "Describe your secure software development lifecycle",
        type: "FREE_TEXT",
        riskWeight: "HIGH" as const,
        controlIndex: 8,
      },
      {
        text: "When was your last independent security assessment or penetration test?",
        type: "DATE",
        riskWeight: "MEDIUM" as const,
        controlIndex: 6,
      },
      {
        text: "Is access to systems based on least privilege and reviewed regularly?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 10,
      },
      {
        text: "What is your maximum acceptable recovery time objective (RTO) in hours?",
        type: "NUMERIC",
        riskWeight: "HIGH" as const,
        controlIndex: 21,
      },
      {
        text: "Are recovery plans tested through exercises at least annually?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 19,
      },
      {
        text: "Do you participate in threat intelligence sharing communities?",
        type: "YES_NO",
        riskWeight: "MEDIUM" as const,
        controlIndex: 18,
      },
    ],
  },
  {
    id: "starter-essential-eight",
    name: "Essential Eight Starter",
    description:
      "Starter questionnaire covering ~12 Essential Eight controls across all eight mitigation strategies.",
    frameworkName: "Essential Eight",
    frameworkVersion: "2024",
    questions: [
      {
        text: "Is application control implemented to prevent unapproved software execution?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 0,
      },
      {
        text: "Are critical application vulnerabilities patched within 48 hours?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 2,
      },
      {
        text: "Are Microsoft Office macros from the internet blocked?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 3,
      },
      {
        text: "Is multi-factor authentication enforced for all users?",
        type: "YES_NO",
        riskWeight: "CRITICAL" as const,
        controlIndex: 5,
      },
      {
        text: "Which MFA methods do you support? (select all)",
        type: "MULTI_SELECT",
        options: [
          "FIDO2 security keys",
          "Authenticator app",
          "SMS",
          "Hardware token",
          "Certificate-based",
          "None",
        ],
        riskWeight: "HIGH" as const,
        controlIndex: 6,
      },
      {
        text: "How often do you verify the integrity and restorability of backups?",
        type: "COMBOBOX",
        options: [
          "Daily",
          "Weekly",
          "Monthly",
          "Quarterly",
          "Annually",
          "Never",
        ],
        riskWeight: "HIGH" as const,
        controlIndex: 7,
      },
      {
        text: "Are privileged admin accounts prevented from accessing the internet and email?",
        type: "YES_NO",
        riskWeight: "HIGH" as const,
        controlIndex: 8,
      },
      {
        text: "Are web browsers and Microsoft Office hardened per vendor guidance?",
        type: "YES_NO",
        riskWeight: "MEDIUM" as const,
        controlIndex: 1,
      },
      {
        text: "Rate your patch management maturity (1 = ad‑hoc, 5 = fully automated)",
        type: "RATING",
        riskWeight: "MEDIUM" as const,
        controlIndex: 4,
      },
      {
        text: "When did you last test your ability to restore critical systems from backups?",
        type: "DATE",
        riskWeight: "MEDIUM" as const,
        controlIndex: 9,
      },
      {
        text: "What percentage of your fleet runs supported operating systems?",
        type: "NUMERIC",
        riskWeight: "HIGH" as const,
        controlIndex: 10,
      },
      {
        text: "Describe your process for managing privileged administrative access",
        type: "FREE_TEXT",
        riskWeight: "HIGH" as const,
        controlIndex: 11,
      },
    ],
  },
];
