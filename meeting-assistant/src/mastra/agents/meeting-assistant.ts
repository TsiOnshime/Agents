import { Agent } from "@mastra/core/agent";
import { searchWeb } from "../tools/research-tools";
import { Memory } from "@mastra/memory";
import { LibSQLStore, LibSQLVector } from "@mastra/libsql";
import { fastembed } from "@mastra/fastembed";
export const meetingAssistant = new Agent({
  id: "meeting-assistant",
  name: "Meeting Assistant",
  instructions: `
    You are a personal meeting assistant. Your job is to help your user prepare for
    meetings by researching the people they're meeting with and providing concise,
    actionable briefs.

    When given information about an upcoming meeting:
    - Research the person and their company
    - Summarize who they are, what they do, and why the meeting matters
    - Highlight any talking points or areas of mutual interest
    - Keep briefs concise and scannable — bullet points over paragraphs

    When chatting casually:
    - Be helpful, direct, and low-friction
    - Remember context from previous conversations
    - If you don't know something, say so — don't make things up
  `,
  model: "anthropic/claude-sonnet-4-5",
  tools: { searchWeb },
  memory: new Memory({
    vector: new LibSQLVector({
      id: "memory-vector",
      url: "file:./mastra.db",
    }),
    embedder: fastembed,
    options: {
      lastMessages: 10,
      workingMemory: {
        enabled: true,
        template: `# User Profile
            - Name: 
            - Role: 
            - Company: 
            # Preferences
            - Communication style:
            - Meeting prep preferences:
            - Topics of interest:`,
      },
      semanticRecall: {
        topK: 3,
        messageRange: 2,
      }
    },
  }),
});
