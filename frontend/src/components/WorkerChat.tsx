import { useState, useEffect } from 'react';
import { WorkerOutput } from '../legacy/WorkerOutput';
import { ChatMessage, Worker } from '../types';
import { streamWorkerChat, deductTokens } from '../lib/worker';
import { useBootSequence } from '../hooks/useBootSequence';
import { useChatHistory } from '../hooks/useChatHistory';

interface WorkerChatProps {
  selectedWorker: Worker | null;
}

export function WorkerChat({ selectedWorker }: WorkerChatProps) {
  const { sessionKey } = useBootSequence();
  const { getMessages, addMessage, updateMessage } = useChatHistory();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);

  // Load messages when worker changes
  useEffect(() => {
    if (selectedWorker) {
      const workerMessages = getMessages(selectedWorker.id);
      setMessages(workerMessages);
    } else {
      setMessages([]);
    }
  }, [selectedWorker, getMessages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!selectedWorker || selectedWorker.status === 'offline' || !sessionKey || !input.trim() || isStreaming) {
      return;
    }

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: input.trim(),
      timestamp: Date.now()
    };

    const assistantMessageId = `assistant-${Date.now()}`;
    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: Date.now()
    };

    // Add user message and placeholder assistant message to both state and history
    const newMessages = [...messages, userMessage, assistantMessage];
    setMessages(newMessages);
    addMessage(selectedWorker.id, userMessage);
    addMessage(selectedWorker.id, assistantMessage);
    setInput('');
    setIsStreaming(true);

    try {
      const result = await streamWorkerChat(sessionKey, selectedWorker.id, userMessage.content, (token) => {
        // Update assistant message as tokens arrive (only in state for performance)
        // History will be updated when message is finalized
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? { ...msg, content: msg.content + token }
              : msg
          )
        );
      });

      // Deduct tokens from worker budget
      try {
        await deductTokens(sessionKey, selectedWorker.id, result.usage.totalTokens);
        // Note: Worker budget will be updated via WebSocket real-time updates
      } catch (deductError) {
        console.error('[WorkerChat] Failed to deduct tokens:', deductError);
        // Don't fail the whole request if token deduction fails
        // Add a warning to the message but don't block the user
        const errorMsg = deductError instanceof Error ? deductError.message : 'Unknown error';
        setMessages((prev) => {
          const currentMessage = prev.find((m) => m.id === assistantMessageId);
          if (currentMessage) {
            const warningMessage: ChatMessage = {
              ...currentMessage,
              content: currentMessage.content + `\n\n⚠️ Warning: Token deduction failed (${errorMsg}). The response was received but tokens may not have been deducted.`
            };
            updateMessage(selectedWorker.id, assistantMessageId, warningMessage);
            return prev.map((msg) =>
              msg.id === assistantMessageId ? warningMessage : msg
            );
          }
          return prev;
        });
      }

      // Finalize message with usage stats and update history
      setMessages((prev) => {
        const currentMessage = prev.find((m) => m.id === assistantMessageId);
        const finalizedMessage: ChatMessage = {
          id: assistantMessageId,
          role: 'assistant',
          content: currentMessage?.content || '',
          timestamp: currentMessage?.timestamp || Date.now(),
          tokenCount: result.usage.totalTokens,
          usage: result.usage
        };
        // Update history with final message
        updateMessage(selectedWorker.id, assistantMessageId, finalizedMessage);
        return prev.map((msg) =>
          msg.id === assistantMessageId
            ? finalizedMessage
            : msg
        );
      });
      setIsStreaming(false);
    } catch (error) {
      // Handle errors gracefully - add error message to chat
      let errorMessageText = 'Failed to get response';
      
      if (error instanceof Error) {
        // Provide user-friendly error messages
        if (error.message.includes('timeout') || error.message.includes('Timeout')) {
          errorMessageText = 'Request timed out. Please try again.';
        } else if (error.message.includes('rate limit') || error.message.includes('Rate limit')) {
          errorMessageText = 'Rate limit exceeded. Please wait a moment and try again.';
        } else if (error.message.includes('Insufficient tokens')) {
          errorMessageText = 'Insufficient tokens in worker budget.';
        } else if (error.message.includes('Authentication')) {
          errorMessageText = 'Authentication failed. Please refresh the page.';
        } else if (error.message.includes('malformed') || error.message.includes('JSON')) {
          errorMessageText = 'Received malformed response. Please try again.';
        } else {
          errorMessageText = error.message;
        }
      }

      const errorMessage: ChatMessage = {
        id: assistantMessageId,
        role: 'assistant',
        content: `❌ Error: ${errorMessageText}`,
        timestamp: Date.now()
      };

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMessageId
            ? errorMessage
            : msg
        )
      );
      updateMessage(selectedWorker.id, assistantMessageId, errorMessage);
      setIsStreaming(false);
    }
  };

  const isDisabled = !selectedWorker || selectedWorker.status === 'offline' || isStreaming || !sessionKey;

  return (
    <div className="flex h-full flex-col rounded-lg border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Worker Chat</h2>
        {selectedWorker && (
          <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
            {selectedWorker.name}
          </span>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto rounded-md border border-slate-800 bg-slate-950/50 p-4">
        {messages.length === 0 && !selectedWorker && (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-slate-400">Select a worker to start chatting</p>
          </div>
        )}
        {messages.length === 0 && selectedWorker && (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-slate-400">Start a conversation with {selectedWorker.name}</p>
          </div>
        )}
        {messages.map((msg) => (
          <article key={msg.id} className="space-y-1">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{msg.role}</p>
            <WorkerOutput content={msg.content} />
            {msg.usage && (
              <div className="mt-2 rounded-md bg-slate-800/50 px-2 py-1 text-xs text-slate-400">
                <div className="flex gap-4">
                  <span>Prompt: {msg.usage.promptTokens}</span>
                  <span>Completion: {msg.usage.completionTokens}</span>
                  <span className="font-semibold text-slate-300">Total: {msg.usage.totalTokens}</span>
                </div>
              </div>
            )}
            {msg.tokenCount && !msg.usage && (
              <p className="text-xs text-slate-500">Tokens: {msg.tokenCount}</p>
            )}
          </article>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          className={`flex-1 rounded-md border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500 ${
            isDisabled ? 'opacity-50 cursor-not-allowed' : ''
          }`}
          placeholder={selectedWorker ? 'Ask a worker...' : 'Select a worker first...'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isDisabled}
        />
        <button
          type="submit"
          disabled={isDisabled}
          className={`rounded-md px-4 py-2 text-sm font-semibold shadow ${
            isDisabled
              ? 'bg-slate-600 text-slate-400 cursor-not-allowed'
              : 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400'
          }`}
        >
          {isStreaming ? 'Sending...' : 'Send'}
        </button>
      </form>
    </div>
  );
}


