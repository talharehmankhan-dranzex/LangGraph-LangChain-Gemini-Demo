import { weaviateClient, QA_CLASS_NAME } from "./weaviateClient.js";

async function ensureSchema() {
  const schema = await weaviateClient.schema.getter().do();
  const exists = schema.classes?.some((c) => c.class === QA_CLASS_NAME);

  if (exists) {
    console.log(`Class ${QA_CLASS_NAME} already exists, skipping creation.`);
  }

  const classDefinition = {
    class: QA_CLASS_NAME,
    description: "Question / Answer entries with file and page references",
    vectorizer: "none",
    multiTenancyConfig: {
      enabled: true,
    },
    properties: [
      {
        name: "fileId",
        dataType: ["string"],
        description: "Identifier for the file this answer came from",
        indexInverted: false,
        moduleConfig: {
          "text2vec-openai": {
            skip: true,
          },
        },
      },
      {
        name: "question",
        dataType: ["text"],
        description: "The question being asked",
      },
      {
        name: "answer",
        dataType: ["text"],
        description: "The answer to the question",
      },
      {
        name: "pageNumber",
        dataType: ["text[]"],
        description: "Page numbers this answer was derived from",
      },
    ],
  };

  if (!exists) {
    await weaviateClient.schema.classCreator().withClass(classDefinition).do();
    console.log(
      `Created class ${QA_CLASS_NAME} with multi-tenancy enabled.`
    );
  }

  // Ensure default tenant exists via REST call, since the typed client
  // helpers differ across versions.
  const scheme = weaviateClient.config?.scheme || "http";
  const host = weaviateClient.config?.host || "localhost:8080";
  const baseUrl = `${scheme}://${host}`;

  try {
    const res = await fetch(
      `${baseUrl}/v1/schema/${QA_CLASS_NAME}/tenants`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([{ name: "tenant-a" }]),
      }
    );

    if (!res.ok) {
      const body = await res.text();
      if (res.status === 422 && body.includes("already exists")) {
        console.log('Tenant "tenant-a" already exists, skipping creation.');
      } else {
        throw new Error(
          `Failed to create tenant "tenant-a": ${res.status} ${body}`
        );
      }
    } else {
      console.log('Created tenant "tenant-a" for class QAEntry (REST).');
    }
  } catch (err) {
    console.error("Error ensuring tenant-a exists:", err);
    throw err;
  }
}

async function insertSampleData() {
  const entries = [
    {
      fileId: "report-2024",
      question: "What were the total sales in Q1 2024?",
      answer: "Total sales in Q1 2024 were $1.2M across all regions.",
      pageNumber: ["3"],
    },
    {
      fileId: "report-2024",
      question: "Which region performed best in Q1 2024?",
      answer: "The North America region outperformed all others in Q1 2024.",
      pageNumber: ["4"],
    },
    {
      fileId: "onboarding-guide",
      question: "How do new users create an account?",
      answer:
        "New users can create an account by clicking 'Sign Up' and filling in the registration form.",
      pageNumber: ["10", "11"],
    },
  ];

  for (const entry of entries) {
    await weaviateClient.data
      .creator()
      .withClassName(QA_CLASS_NAME)
      .withProperties(entry)
      .withTenant("tenant-a")
      .do();
  }

  console.log(
    `Inserted ${entries.length} fictional QA entries into tenant "tenant-a".`
  );
}

async function main() {
  try {
    await ensureSchema();
    await insertSampleData();
  } catch (err) {
    console.error("Error initializing Weaviate:", err);
  }
}

main();


