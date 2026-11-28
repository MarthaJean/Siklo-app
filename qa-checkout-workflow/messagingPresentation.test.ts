import assert from "node:assert/strict";
import test from "node:test";
import { decorateMessages, filterConversations, unreadConversationCount } from "../src/components/messaging/messagingPresentation.ts";
import { notificationDestination } from "../src/components/notifications/notificationDestination.ts";
import type { ChatMessage, Conversation } from "../src/services/messagingService.ts";

const conversation = (overrides: Partial<Conversation> = {}) => ({
  id: 1, other_participant_name: "Maya", context_title: "Rice husks", listing_title: "Rice husks",
  context_type: "listing", listing_id: 10, order_id: null, latest_message: "Is it available?",
  unread_count: 2, created_at: "2026-11-25T01:00:00Z", latest_message_at: null,
  buyer_id: "buyer", seller_id: "seller", ...overrides,
}) as Conversation;
const message = (id: string, sender_id: string, created_at: string) => ({
  id, sender_id, created_at, body: id, conversation_id: 1, sender_name: null, read_at: null,
}) as ChatMessage;

test("inbox searches actual participant, product, and order data and filters unread", () => {
  const items = [
    conversation(),
    conversation({ id: 2, other_participant_name: "Lina", listing_title: null, context_title: "Order #ABC", order_id: "abc-123", unread_count: 0 }),
  ];
  assert.equal(unreadConversationCount(items), 1);
  assert.deepEqual(filterConversations(items, "unread", "").map((item) => item.id), [1]);
  assert.deepEqual(filterConversations(items, "all", "MAYA").map((item) => item.id), [1]);
  assert.deepEqual(filterConversations(items, "all", "rice").map((item) => item.id), [1]);
  assert.deepEqual(filterConversations(items, "all", "ABC-123").map((item) => item.id), [2]);
  assert.deepEqual(filterConversations(items, "unread", "abc").map((item) => item.id), []);
});

test("message groups retain persisted order and separate days and senders", () => {
  const entries = decorateMessages([
    message("first", "buyer", "2026-11-24T01:00:00Z"),
    message("second", "buyer", "2026-11-24T01:01:00Z"),
    message("third", "seller", "2026-11-24T01:02:00Z"),
    message("fourth", "seller", "2026-11-25T01:02:00Z"),
  ]);
  assert.deepEqual(entries.map((entry) => entry.message.id), ["first", "second", "third", "fourth"]);
  assert.deepEqual(entries.map((entry) => entry.showSender), [true, false, true, true]);
  assert.deepEqual(entries.map((entry) => entry.dateBreak), [true, false, false, true]);
});

test("notification destinations keep Buyer and Seller order routes distinct", () => {
  assert.deepEqual(notificationDestination({ conversation_id: 5, order_id: null }, false), { path: "/chat", query: { conversation: "5" } });
  assert.deepEqual(notificationDestination({ conversation_id: null, order_id: "order-id" }, false), { path: "/orders", query: { order: "order-id" } });
  assert.deepEqual(notificationDestination({ conversation_id: null, order_id: "order-id" }, true), { path: "/mylistings", query: { section: "transactions" } });
  assert.equal(notificationDestination({ conversation_id: null, order_id: null }, false), null);
});
