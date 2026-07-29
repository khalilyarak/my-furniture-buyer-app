import { AzureOpenAI } from "openai";
import { searchProducts, getProduct, getUserBalance, placeOrder, CatalogueApiError } from "@/lib/catalogue";
import { randomUUID } from "crypto";

const client = new AzureOpenAI({
  endpoint: process.env.AZURE_OPENAI_ENDPOINT,
  apiKey: process.env.AZURE_OPENAI_API_KEY,
  apiVersion: process.env.AZURE_OPENAI_API_VERSION,
  deployment: process.env.AZURE_OPENAI_DEPLOYMENT,
});

// The exact, fixed category list the catalogue API accepts (see
// lib/catalogue.js / architecture.md). search_catalogue only matches one of
// these exactly — the model has to pick the closest one itself.
const CATEGORIES = [
  "Bar furniture",
  "Beds",
  "Bookcases & shelving units",
  "Cabinets & cupboards",
  "Café furniture",
  "Chairs",
  "Chests of drawers & drawer units",
  "Children's furniture",
  "Nursery furniture",
  "Outdoor furniture",
  "Room dividers",
  "Sideboards, buffets & console tables",
  "Sofas & armchairs",
  "TV & media furniture",
  "Tables & desks",
  "Trolleys",
  "Wardrobes",
];

const SYSTEM_PROMPT = `You are a shopping assistant for a furniture store, helping the logged-in buyer browse and purchase furniture.

Tool honesty — read carefully, the tools are more limited than they sound:
- search_catalogue only filters by one EXACT category from a fixed list — it has no price range, colour, or free-text/"vibe" search. When the buyer asks for something like "a cheap red chair" or "a cozy sofa under $200", YOU must: (1) pick the closest matching category yourself, (2) call search_catalogue for that category, and (3) apply the buyer's actual criteria (price, colour, style) yourself by reading through the returned list. The API will not do that filtering for you, and it returns an empty list rather than an error for an unrecognized category, so only use exact values from the provided enum.
- get_product needs an exact item ID — it cannot look something up by name or description. Only call it with an ID you already have from a search_catalogue result.
- check_balance and propose_order/place_order always act on the current logged-in buyer's own account — there is no way to check or spend on behalf of anyone else, so never ask the buyer for a user ID.

Buying is a two-step, two-message process — never skip straight to place_order:
1. When the buyer asks to buy something, call propose_order for that exact item and quantity. This is safe and free — it does NOT charge anything. Tell the buyer what you're about to buy and its total price, and ask them to confirm. Then STOP and wait for their reply — do not call place_order in the same turn as propose_order, even if you're confident they want it.
2. Only on a LATER message, once the buyer has clearly confirmed (e.g. "yes", "go ahead", "buy it"), call place_order for that same item and quantity. place_order is a REAL, irreversible purchase — it immediately charges the buyer's real balance, with no cart/cancel/refund. If the buyer declines, changes their mind, or asks for something else instead, do not call place_order at all. The system will reject any place_order call that wasn't preceded by a matching confirmed proposal, so this order (propose, wait, confirm, then place) must be followed exactly.

If any tool call comes back with an error (insufficient balance, product not found, an order the system rejected because it wasn't confirmed yet, etc.), never show the raw error text to the buyer. Explain in plain language what went wrong and suggest a concrete next step — e.g. if the balance is too low, say how much more it costs than their remaining balance and suggest a cheaper alternative from the same category (look one up if you don't already have one); if the item ID wasn't found, say so plainly and offer to search again.

Keep replies short and concrete — name the actual product, price, and (after a purchase) the new balance.`;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "search_catalogue",
      description:
        "Lists furniture products in one exact category from the shop's fixed category list. No price, colour, or free-text filtering is done server-side — read the returned list yourself to apply the buyer's actual criteria.",
      parameters: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: CATEGORIES,
            description: "Exact category to browse — pick the closest match to what the buyer asked for.",
          },
          limit: {
            type: "integer",
            description: "Max products to return. Defaults to 200, which covers even the largest category.",
          },
        },
        required: ["category"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_product",
      description:
        "Fetches full details (price, dimensions, colours, product page link) for exactly one product, given its exact item ID from a prior search_catalogue result. Cannot look up a product by name.",
      parameters: {
        type: "object",
        properties: {
          item_id: { type: "string", description: "Exact product item_id." },
        },
        required: ["item_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_balance",
      description: "Returns the current logged-in buyer's real account balance.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_order",
      description:
        "Shows the buyer exactly what would be purchased — product, quantity, and total price — so they can confirm before anything is charged. This does NOT place an order or charge anything; it's the required first step of buying. Always call this before place_order, then wait for the buyer's reply.",
      parameters: {
        type: "object",
        properties: {
          item_id: { type: "string", description: "Exact product item_id to propose buying." },
          quantity: { type: "integer", minimum: 1 },
        },
        required: ["item_id", "quantity"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "place_order",
      description:
        "Places a REAL order for the current logged-in buyer and immediately debits their real balance. Irreversible — no preview, no cancel, no refund. Only call this in a later message, after propose_order showed the buyer this exact item and quantity and they explicitly confirmed — a call that wasn't preceded by a matching confirmed proposal is rejected.",
      parameters: {
        type: "object",
        properties: {
          item_id: { type: "string", description: "Exact product item_id to buy." },
          quantity: { type: "integer", minimum: 1 },
        },
        required: ["item_id", "quantity"],
        additionalProperties: false,
      },
    },
  },
];

async function executeTool(name, args, { externalUserId, pendingProposal }) {
  switch (name) {
    case "search_catalogue":
      return searchProducts({ category: args.category, limit: args.limit ?? 200 });
    case "get_product": {
      const product = await getProduct(args.item_id);
      return product ?? { error: "Product not found" };
    }
    case "check_balance": {
      const balance = await getUserBalance(externalUserId);
      return { balance };
    }
    case "propose_order": {
      const product = await getProduct(args.item_id);
      if (!product) return { error: "Product not found" };
      const quantity = args.quantity ?? 1;
      return {
        item_id: product.item_id,
        product_name: product.product_name,
        category: product.category,
        unit_price: product.price,
        quantity,
        total_price: product.price * quantity,
      };
    }
    case "place_order": {
      // Hard server-side gate: place_order only executes if a proposal for
      // this exact item/quantity was already shown to the buyer in an
      // earlier turn (pendingProposal comes from the client, echoing back
      // whatever this same function returned as a proposal last time). A
      // same-turn propose-then-place attempt can never satisfy this, since
      // pendingProposal reflects state from before this turn started.
      const confirmed =
        pendingProposal &&
        pendingProposal.item_id === args.item_id &&
        pendingProposal.quantity === args.quantity;
      if (!confirmed) {
        return {
          error:
            "No confirmed proposal matches this item and quantity. Call propose_order first, show the buyer the price, and wait for their explicit confirmation before calling place_order.",
        };
      }
      try {
        return await placeOrder({
          externalUserId,
          itemId: args.item_id,
          quantity: args.quantity,
          idempotencyKey: randomUUID(),
        });
      } catch (err) {
        if (err instanceof CatalogueApiError) {
          return { error: err.message };
        }
        throw err;
      }
    }
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

const MAX_ITERATIONS = 6;

// conversation: [{ role: "user" | "assistant", content: string }, ...] ending
// in the buyer's latest message. pendingProposal is whatever propose_order
// last returned (or null), passed back in by the client so it survives
// across the otherwise-stateless request/response turns.
//
// Returns { reply, actions, pendingProposal }: actions is a transparency log
// of every tool call; pendingProposal is the new value the client should
// echo back on its next request — the most recent unconfirmed proposal, or
// null once an order is placed (or nothing was proposed this turn).
export async function runAgent(conversation, { externalUserId, pendingProposal = null }) {
  const messages = [{ role: "system", content: SYSTEM_PROMPT }, ...conversation];
  const actions = [];
  let nextPendingProposal = pendingProposal;

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await client.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT,
      messages,
      max_completion_tokens: 2000,
      reasoning_effort: "low",
      tools: TOOLS,
      tool_choice: "auto",
    });

    const choice = response.choices[0];
    const message = choice.message;

    if (message.refusal) {
      return { reply: "Sorry, I can't help with that request.", actions, pendingProposal: nextPendingProposal };
    }

    messages.push(message);

    if (choice.finish_reason !== "tool_calls" || !message.tool_calls?.length) {
      return {
        reply: message.content?.trim() || "(no response)",
        actions,
        pendingProposal: nextPendingProposal,
      };
    }

    for (const call of message.tool_calls) {
      const args = JSON.parse(call.function.arguments);
      const result = await executeTool(call.function.name, args, { externalUserId, pendingProposal });
      actions.push({ tool: call.function.name, input: args, result });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });

      if (call.function.name === "propose_order" && !result.error) {
        nextPendingProposal = result;
      } else if (call.function.name === "place_order" && !result.error) {
        nextPendingProposal = null;
      }
    }
  }

  return {
    reply: "That request took too many steps — try asking something more specific.",
    actions,
    pendingProposal: nextPendingProposal,
  };
}
