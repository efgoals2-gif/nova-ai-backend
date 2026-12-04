const express = require("express");
const cors = require("cors");
const multer = require("multer");
const pdf = require("pdf-parse");
const path = require("path");

const app = express();

const PORT = process.env.PORT || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-6-luna";

// ------------------------------
// MIDDLEWARE
// ------------------------------

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Serve the NOVA LEARN frontend from the public folder.
app.use(express.static(path.join(__dirname, "public")));

// ------------------------------
// PDF UPLOAD SETTINGS
// ------------------------------

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: (req, file, callback) => {
    const isPDF =
      file.mimetype === "application/pdf" &&
      file.originalname.toLowerCase().endsWith(".pdf");

    if (!isPDF) {
      return callback(new Error("Please upload a PDF file."));
    }

    callback(null, true);
  }
});

// ------------------------------
// HOME AND HEALTH CHECK
// ------------------------------

// If public/index.html exists, Express serves it first.
// This route remains as a fallback.
app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "NOVA LEARN",
    version: "1.0.0",
    features: [
      "PDF Chapter Upload",
      "Adaptive Learning",
      "Prerequisite Assessment",
      "Personalised Teaching",
      "PDF to Symbol Notes",
      "Multilingual Learning"
    ]
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "online",
    name: "NOVA LEARN",
    version: "1.0.0"
  });
});

// ------------------------------
// OPENAI RESPONSE FUNCTION
// ------------------------------

function extractText(data) {
  if (data.output_text) {
    return data.output_text.trim();
  }

  let result = "";

  if (Array.isArray(data.output)) {
    for (const item of data.output) {
      if (Array.isArray(item.content)) {
        for (const part of item.content) {
          if (part.text) {
            result += part.text;
          }
        }
      }
    }
  }

  return result.trim();
}

async function askAI(instructions, input, tokenLimit = 1200) {
  if (!OPENAI_API_KEY) {
    throw new Error(
      "OPENAI_API_KEY is missing from Render environment variables."
    );
  }

  const response = await fetch(
    "https://api.openai.com/v1/responses",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        instructions,
        input,
        max_output_tokens: tokenLimit,
        store: false
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    console.error("OpenAI API error:", data);

    throw new Error(
      data.error?.message || "AI request failed."
    );
  }

  const answer = extractText(data);

  if (!answer) {
    throw new Error("AI returned an empty response.");
  }

  return answer;
}

// ------------------------------
// PDF UPLOAD AND EXTRACTION
// ------------------------------

app.post("/api/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: "Please select a PDF chapter."
      });
    }

    const parsed = await pdf(req.file.buffer);

    const chapterText = parsed.text
      .replace(/\s+/g, " ")
      .trim();

    if (!chapterText) {
      return res.status(400).json({
        error: "No readable text found. This PDF may contain scanned images."
      });
    }

    if (chapterText.length < 100) {
      return res.status(400).json({
        error: "The PDF contains too little readable text."
      });
    }

    const limitedText = chapterText.slice(0, 60000);

    res.json({
      success: true,
      filename: req.file.originalname,
      pages: parsed.numpages,
      characters: limitedText.length,
      chapterText: limitedText,
      message: "Chapter uploaded and text extracted successfully."
    });

  } catch (error) {
    console.error("PDF error:", error.message);

    res.status(500).json({
      error: "Could not read this PDF. Please try another file."
    });
  }
});

// ------------------------------
// ADAPTIVE LEARNING:
// PREREQUISITE ASSESSMENT
// ------------------------------

app.post("/api/diagnose", async (req, res) => {
  try {
    const {
      subject,
      grade,
      language
    } = req.body;

    if (!subject || !grade || !language) {
      return res.status(400).json({
        error: "Subject, grade and language are required."
      });
    }

    const instructions = `
You are NOVA LEARN, an adaptive educational tutor.

Create a short prerequisite knowledge assessment.

SUBJECT: ${subject}
STUDENT LEVEL: ${grade}
LANGUAGE: ${language}

IMPORTANT RULES:

1. Create exactly 6 questions.
2. Questions must test general prerequisite knowledge.
3. Do NOT copy questions from a student's uploaded chapter.
4. Start with basic concepts and gradually increase difficulty.
5. Use different question styles.
6. Keep the language simple and understandable.
7. Do not assume the student already knows the topic.
8. Do not judge or shame the student.
9. Explain that this is an initial estimate, not a final judgement of ability.

For each question provide:
- Question number
- Question
- Four options (A, B, C, D)

Do NOT reveal the correct answers yet.

Finish by asking the student to submit their answers.
`;

    const reply = await askAI(
      instructions,
      "Create the prerequisite assessment.",
      1200
    );

    res.json({
      success: true,
      assessment: reply,
      text: reply
    });

  } catch (error) {
    console.error("Assessment error:", error.message);

    res.status(500).json({
      error: error.message
    });
  }
});

// ------------------------------
// ADAPTIVE LEARNING:
// PERSONAL TEACHING
// ------------------------------

app.post("/api/teach", async (req, res) => {
  try {
    const {
      chapterText,
      subject,
      grade,
      language,
      studentAnswers
    } = req.body;

    if (!chapterText || !subject || !language) {
      return res.status(400).json({
        error: "Chapter text, subject and language are required."
      });
    }

    const safeChapter = String(chapterText).slice(0, 60000);

    const instructions = `
You are NOVA LEARN, a patient and intelligent personal teacher.

YOUR GOAL:
Teach the student the uploaded chapter in a personalised way.

STUDENT DETAILS:
Subject: ${subject}
Grade: ${grade || "Not specified"}
Preferred language: ${language}

STUDENT ASSESSMENT ANSWERS:
${JSON.stringify(studentAnswers || "Not provided")}

UPLOADED CHAPTER:
${safeChapter}

TEACHING RULES:

1. Teach using the uploaded chapter as the main source.
2. Identify the important concepts in the chapter.
3. Estimate the student's current understanding from their answers.
4. Adapt explanations to the student's demonstrated level.
5. If the student struggles, explain the prerequisite concepts first.
6. Use simple language and practical examples.
7. Explain formulas and every important symbol.
8. Use equations where necessary.
9. Break difficult concepts into small lessons.
10. Include a small challenge after each concept.
11. Give feedback without shaming the student.
12. Do not claim that six questions establish the student's complete ability.
13. Never invent information that is not supported by the chapter.
14. If the chapter is unclear or incomplete, say so.

FORMAT:

# Welcome to your learning journey

# Your learning level
Explain the initial assessment carefully.

# Chapter roadmap
List the main concepts in learning order.

# Lesson 1
Explain the first concept.

# Example
Give a simple example.

# Formula and symbols
Explain relevant formulas and symbols.

# Mini challenge
Give 2 questions for the student to try.

Teach in ${language}.
`;

    const reply = await askAI(
      instructions,
      "Start the personalised learning journey.",
      2200
    );

    res.json({
      success: true,
      lesson: reply,
      text: reply
    });

  } catch (error) {
    console.error("Teaching error:", error.message);

    res.status(500).json({
      error: error.message
    });
  }
});

// ------------------------------
// ADAPTIVE LEARNING:
// STUDENT FOLLOW-UP
// ------------------------------

app.post("/api/answer", async (req, res) => {
  try {
    const {
      chapterText,
      subject,
      language,
      question,
      studentAnswer,
      previousLesson
    } = req.body;

    if (!question) {
      return res.status(400).json({
        error: "Please enter a question."
      });
    }

    const instructions = `
You are NOVA LEARN, an adaptive personal tutor.

Subject: ${subject || "General"}
Language: ${language || "English"}

Chapter context:
${String(chapterText || "").slice(0, 20000)}

Previous lesson:
${String(previousLesson || "").slice(0, 5000)}

Student question:
${question}

Student answer:
${studentAnswer || "The student is asking for an explanation, not submitting an answer."}

Your tasks:

1. Answer the student's question.
2. If an answer was submitted, check it.
3. Explain what is correct.
4. Gently correct mistakes.
5. Explain the concept simply.
6. Give a useful example.
7. Adapt the explanation to the student's response.
8. End with one short follow-up challenge.

Use the requested language.
`;

    const reply = await askAI(
      instructions,
      "Give personalised feedback and continue teaching.",
      1200
    );

    res.json({
      success: true,
      feedback: reply,
      text: reply
    });

  } catch (error) {
    console.error("Answer error:", error.message);

    res.status(500).json({
      error: error.message
    });
  }
});

// ------------------------------
// PDF TO SYMBOL NOTES
// ------------------------------

app.post("/api/notes", async (req, res) => {
  try {
    const {
      chapterText,
      subject,
      language
    } = req.body;

    if (!chapterText || !subject || !language) {
      return res.status(400).json({
        error: "Chapter text, subject and language are required."
      });
    }

    const safeChapter = String(chapterText).slice(0, 60000);

    const instructions = `
You are NOVA LEARN's PDF-to-Symbol Notes engine.

SUBJECT: ${subject}
LANGUAGE: ${language}

SOURCE CHAPTER:
${safeChapter}

Transform the chapter into clear revision notes.

REQUIREMENTS:

1. Preserve the important information from the source.
2. Use simple explanations.
3. Use symbols, arrows and visual text layouts.
4. Explain every important formula.
5. Define each variable and its unit.
6. Include examples where the chapter supports them.
7. Highlight important definitions.
8. Include a quick revision section.
9. Include common mistakes where relevant.
10. Never invent facts or formulas.
11. If information is missing, clearly mention it.

FORMAT:

# CHAPTER TITLE

## Big Picture
Short overview.

## Concept Map
Use arrows to connect concepts.

## Important Concepts
Simple explanations.

## Formula Sheet
Formula + meaning of symbols + units.

## Visual Memory Notes
Use symbols, arrows and compact layouts.

## Worked Examples
Step-by-step examples based on the chapter.

## Quick Revision
Important points.

## Self-Test
Five revision questions.

Write in ${language}.
`;

    const reply = await askAI(
      instructions,
      "Create the symbol-based revision notes.",
      2500
    );

    res.json({
      success: true,
      notes: reply,
      text: reply
    });

  } catch (error) {
    console.error("Notes error:", error.message);

    res.status(500).json({
      error: error.message
    });
  }
});

// ------------------------------
// ERROR HANDLER
// ------------------------------

app.use((err, req, res, next) => {
  console.error("Server error:", err.message);

  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      error: "File upload failed. Maximum PDF size is 10 MB."
    });
  }

  res.status(500).json({
    error: err.message || "Internal server error."
  });
});

// ------------------------------
// START SERVER
// ------------------------------

app.listen(PORT, () => {
  console.log(`NOVA LEARN running on port ${PORT}`);
});
