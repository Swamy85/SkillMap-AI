import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import JSZip from "jszip";

const FIXTURES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

export function readFixtureBuffer(fileName) {
  return readFile(path.join(FIXTURES_DIR, fileName));
}

function escapePdfText(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/**
 * Builds a minimal, valid single-page PDF containing the provided text lines.
 * Used to test real PDF text extraction without shipping a binary fixture.
 */
export function createPdfBuffer(lines) {
  const contentLines = ["BT", "/F1 11 Tf", "50 760 Td", "14 TL"];
  lines.forEach((line, index) => {
    const command = `(${escapePdfText(line)}) Tj`;
    contentLines.push(index === 0 ? command : `T* ${command}`);
  });
  contentLines.push("ET");
  const stream = `${contentLines.join("\n")}\n`;

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}endstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n"
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += object;
  }

  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let index = 1; index < offsets.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Builds a minimal valid DOCX package containing the provided paragraphs.
 */
export async function createDocxBuffer(paragraphs) {
  const zip = new JSZip();

  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      "</Types>"
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      "</Relationships>"
  );

  const body = paragraphs
    .map((paragraph) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(paragraph)}</w:t></w:r></w:p>`)
    .join("");

  zip.file(
    "word/document.xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      `<w:body>${body}</w:body></w:document>`
  );

  return zip.generateAsync({ type: "nodebuffer" });
}

export const SAMPLE_RESUME_LINES = [
  "Jane Doe - Software Engineer",
  "Skills: JavaScript, TypeScript, React, Node.js, Express, PostgreSQL, Docker, AWS, Git",
  "Experience: Built a task management web application using React and Node.js at Acme Corp (2022 - 2025).",
  "Education: B.Sc. in Computer Science, State University, 2021",
  "Projects: Skill Map - a React dashboard that visualizes skill profiles using charts."
];

export const SAMPLE_JOB_DESCRIPTION =
  "Frontend Developer. We are looking for a Frontend Developer with strong experience in React, JavaScript, and TypeScript. " +
  "Required qualifications: 3+ years building web applications, experience with HTML, CSS, and Git. " +
  "Preferred skills: Next.js, testing with Jest, and accessibility. " +
  "Responsibilities: Build responsive user interfaces, collaborate with designers, and maintain component libraries. " +
  "Education: Bachelor's degree in Computer Science or equivalent experience.";

export function createValidRoadmapResponse(skills = ["HTML", "CSS", "Next.js"]) {
  const priorities = ["high", "high", "low", "medium", "medium", "low"];
  return {
    steps: skills.map((skill, index) => ({
      skill,
      priority: priorities[index % priorities.length],
      phase: Math.min(4, (index % 4) + 1),
      rationale: `Close the ${skill} gap identified in the analysis.`,
      objectives: [`Learn ${skill} fundamentals`, `Apply ${skill} in a small project`],
      project: `Build a small project that uses ${skill}`,
      estimatedHours: 12 + index * 4
    }))
  };
}

export function createCompactAIResponse({ job = true } = {}) {
  return {
    resume: {
      skills: [
        {
          name: "JavaScript",
          category: "programming-language",
          evidence: "Skills: JavaScript, TypeScript",
          evidenceLocation: "Skills",
          confidencePercent: 80,
          proficiencyLevel: "intermediate",
          proficiencyScore: 60
        },
        {
          name: "React",
          category: "framework",
          evidence: "Built a task management web application using React and Node.js",
          evidenceLocation: "Experience",
          confidencePercent: 90,
          proficiencyLevel: "intermediate",
          proficiencyScore: 68
        },
        {
          name: "PostgreSQL",
          category: "database",
          evidence: "Skills: ... PostgreSQL ...",
          evidenceLocation: "Skills",
          confidencePercent: 35,
          proficiencyLevel: "beginner",
          proficiencyScore: 25
        },
        {
          name: "javascript",
          category: "technical",
          evidence: "Duplicate entry that should be dropped",
          evidenceLocation: "Skills",
          confidencePercent: 50,
          proficiencyLevel: "beginner",
          proficiencyScore: 20
        }
      ],
      education: [
        {
          institution: "State University",
          degree: "B.Sc.",
          fieldOfStudy: "Computer Science",
          startDate: "",
          endDate: "2021"
        }
      ],
      experience: [
        {
          company: "Acme Corp",
          jobTitle: "Software Engineer",
          location: "",
          startDate: "2022",
          endDate: "2025",
          highlights: ["Built a task management web application using React and Node.js"]
        }
      ],
      projects: [
        {
          name: "Skill Map",
          description: "A React dashboard that visualizes skill profiles using charts.",
          technologies: ["React"]
        }
      ],
      certifications: []
    },
    job: job
      ? {
          title: "Frontend Developer",
          requiredSkills: [
            { name: "React", category: "framework", evidenceFromJob: "strong experience in React" },
            { name: "TypeScript", category: "programming-language", evidenceFromJob: "JavaScript, and TypeScript" }
          ],
          preferredSkills: [
            { name: "Next.js", category: "framework", evidenceFromJob: "Preferred skills: Next.js" }
          ],
          experienceRequirements: ["3+ years building web applications"],
          educationRequirements: ["Bachelor's degree in Computer Science"],
          responsibilities: ["Build responsive user interfaces"],
          qualifications: ["Strong experience in React and TypeScript"]
        }
      : null
  };
}

export function createValidAIResponse({ job = true } = {}) {
  const skill = (name, evidence, evidenceLocation, confidence, proficiencyLevel, proficiencyScore) => ({
    name,
    evidence,
    evidenceLocation,
    confidence,
    proficiencyLevel,
    proficiencyScore
  });

  return {
    resume: {
      technicalSkills: [
        skill(
          "Web Application Development",
          "Built a task management web application using React and Node.js",
          "Experience",
          0.86,
          "intermediate",
          65
        )
      ],
      programmingLanguages: [
        skill("JavaScript", "Skills: JavaScript, TypeScript", "Skills", 0.8, "intermediate", 60),
        skill("TypeScript", "Skills: JavaScript, TypeScript", "Skills", 0.55, "beginner", 30)
      ],
      frameworks: [
        skill("React", "Built a task management web application using React and Node.js", "Experience", 0.9, "intermediate", 68)
      ],
      databases: [skill("PostgreSQL", "Skills: ... PostgreSQL ...", "Skills", 0.35, "beginner", 25)],
      cloudTechnologies: [skill("AWS", "Skills: ... AWS ...", "Skills", 0.3, "beginner", 20)],
      developmentTools: [
        skill("Docker", "Skills: ... Docker ...", "Skills", 0.35, "beginner", 25),
        skill("Git", "Skills: ... Git", "Skills", 0.5, "beginner", 35)
      ],
      softSkills: [skill("Collaboration", "Built a task management web application using React and Node.js at Acme Corp", "Experience", 0.45, "beginner", 30)],
      education: [
        {
          institution: "State University",
          degree: "B.Sc.",
          fieldOfStudy: "Computer Science",
          startDate: "",
          endDate: "2021",
          details: ""
        }
      ],
      experience: [
        {
          company: "Acme Corp",
          jobTitle: "Software Engineer",
          location: "",
          startDate: "2022",
          endDate: "2025",
          highlights: ["Built a task management web application using React and Node.js"]
        }
      ],
      projects: [
        {
          name: "Skill Map",
          description: "A React dashboard that visualizes skill profiles using charts.",
          technologies: ["React"],
          highlights: []
        }
      ],
      certifications: []
    },
    job: job
      ? {
          title: "Frontend Developer",
          requiredSkills: [
            {
              name: "React",
              category: "framework",
              evidenceFromJob: "strong experience in React, JavaScript, and TypeScript"
            },
            {
              name: "JavaScript",
              category: "programming-language",
              evidenceFromJob: "strong experience in React, JavaScript, and TypeScript"
            },
            {
              name: "TypeScript",
              category: "programming-language",
              evidenceFromJob: "strong experience in React, JavaScript, and TypeScript"
            },
            {
              name: "HTML",
              category: "programming-language",
              evidenceFromJob: "experience with HTML, CSS, and Git"
            },
            {
              name: "CSS",
              category: "programming-language",
              evidenceFromJob: "experience with HTML, CSS, and Git"
            },
            {
              name: "Git",
              category: "tool",
              evidenceFromJob: "experience with HTML, CSS, and Git"
            }
          ],
          preferredSkills: [
            { name: "Next.js", category: "framework", evidenceFromJob: "Preferred skills: Next.js, testing with Jest" },
            { name: "Jest", category: "tool", evidenceFromJob: "testing with Jest" },
            { name: "React", category: "framework", evidenceFromJob: "duplicate of required skill" }
          ],
          experienceRequirements: ["3+ years building web applications"],
          educationRequirements: ["Bachelor's degree in Computer Science or equivalent experience"],
          responsibilities: ["Build responsive user interfaces", "Collaborate with designers", "Maintain component libraries"],
          qualifications: ["Strong experience in React, JavaScript, and TypeScript", "Experience with HTML, CSS, and Git"]
        }
      : null
  };
}
