import { useState, useEffect, useCallback } from 'react';
import { ChatMessage } from '../types';

const STORAGE_KEY = 'nano-worker-chat-history';

interface ChatHistory {
  [workerId: string]: ChatMessage[];
}

/**
 * Hook to manage per-worker chat history with localStorage persistence.
 */
export function useChatHistory() {
  const [history, setHistory] = useState<ChatHistory>({});

  // Load history from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as ChatHistory;
        setHistory(parsed);
      }
    } catch (error) {
      console.error('[useChatHistory] Error loading from localStorage:', error);
    }
  }, []);

  // Save to localStorage whenever history changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (error) {
      console.error('[useChatHistory] Error saving to localStorage:', error);
    }
  }, [history]);

  // Get messages for a specific worker
  const getMessages = useCallback(
    (workerId: string): ChatMessage[] => {
      return history[workerId] || [];
    },
    [history]
  );

  // Add a message to a worker's history
  const addMessage = useCallback((workerId: string, message: ChatMessage) => {
    setHistory((prev) => {
      const workerMessages = prev[workerId] || [];
      return {
        ...prev,
        [workerId]: [...workerMessages, message]
      };
    });
  }, []);

  // Update a message in a worker's history
  const updateMessage = useCallback((workerId: string, messageId: string, updates: Partial<ChatMessage>) => {
    setHistory((prev) => {
      const workerMessages = prev[workerId] || [];
      return {
        ...prev,
        [workerId]: workerMessages.map((msg) => (msg.id === messageId ? { ...msg, ...updates } : msg))
      };
    });
  }, []);

  // Clear history for a specific worker
  const clearHistory = useCallback((workerId: string) => {
    setHistory((prev) => {
      const { [workerId]: _, ...rest } = prev;
      return rest;
    });
  }, []);

  return {
    getMessages,
    addMessage,
    updateMessage,
    clearHistory
  };
}

