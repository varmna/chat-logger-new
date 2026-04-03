// ==UserScript==
// @name         Harmony Chat Logger - Clean Q&A (V6+)
// @namespace    http://tampermonkey.net/
// @version      2.4
// @description  Logs clean user questions and model responses (filters UI metadata)
// @match        https://gamma.console.harmony.a2z.com/bc-rag-simulator/*
// @match        https://beta.console.harmony.a2z.com/bc-rag-simulator/*
// @run-at       document-idle
// @grant        GM_setValue
// @grant        GM_getValue
// ==/UserScript==

(function () {
    'use strict';

    let conversations = [];

    /* ===================== STORAGE ===================== */

    async function loadStoredConversations() {
        const saved = await GM_getValue('chat_conversations', '[]');
        try {
            conversations = JSON.parse(saved);
        } catch {
            conversations = [];
        }
    }

    async function saveConversations() {
        await GM_setValue('chat_conversations', JSON.stringify(conversations));
    }

    function resetConversationsIfNewDay() {
        const last = GM_getValue('last_reset_date');
        const today = new Date().toISOString().split('T')[0];
        if (last !== today) {
            conversations = [];
            GM_setValue('chat_conversations', '[]');
            GM_setValue('last_reset_date', today);
        }
    }

    /* ===================== CSV ===================== */

    function csvEscape(text) {
        if (!text) return '""';
        return `"${text.replace(/\r?\n|\r/g, ' ')
            .replace(/"/g, '""')
            .replace(/\s+/g, ' ')
            .trim()}"`;
    }

    function cleanFeedbackId(id) {
        return id.replace(/feedback id:/i, '').trim();
    }

    function downloadCSV() {
        if (!conversations.length) {
            alert('No conversations found.');
            return;
        }

        let csv = 'Question,Response,Feedback ID,Timestamp\n';

        conversations.forEach(c => {
            csv += [
                csvEscape(c.question),
                csvEscape(c.response),
                csvEscape(cleanFeedbackId(c.feedbackId || '')),
                csvEscape(c.timestamp)
            ].join(',') + '\n';
        });

        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `chat_log_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    /* ===================== UI ===================== */

    function createDownloadButton() {
        if (document.getElementById('harmony-chat-log-btn')) return;

        const btn = document.createElement('button');
        btn.id = 'harmony-chat-log-btn';
        btn.textContent = '⬇️';

        btn.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            width: 40px;
            height: 40px;
            background: black;
            color: white;
            border: none;
            border-radius: 50%;
            cursor: pointer;
            font-size: 20px;
            z-index: 9999999;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 2px 6px rgba(0,0,0,.3);
        `;

        btn.onclick = downloadCSV;
        document.body.appendChild(btn);
    }

    /* ===================== DOM HELPERS ===================== */

    function getFeedbackId() {
        const selectors = [
            '[class*="feedback-id"]',
            '[data-testid*="feedback"]',
            '.feedback-id'
        ];
        for (const s of selectors) {
            const el = document.querySelector(s);
            if (el) return el.textContent.trim();
        }
        return '';
    }

    function findMessageList() {
        const selectors = [
            '[class*="message-list"]',
            '[class*="MessageList"]',
            '.chat-messages',
            '.conversation-container'
        ];
        for (const s of selectors) {
            const el = document.querySelector(s);
            if (el) return el;
        }
        return null;
    }

    function findSubmitButton() {
        const selectors = [
            'button[type="submit"]',
            'button[class*="send"]',
            'button[class*="submit"]'
        ];
        for (const s of selectors) {
            const el = document.querySelector(s);
            if (el) return el;
        }
        return null;
    }

    /* ===================== CAPTURE ===================== */

    function captureConversationAfterSubmit() {
        const list = findMessageList();
        if (!list) return;

        const blacklist = [
            'load api response metadata',
            'trigger message classifier',
            'latency metrics',
            'reset count',
            'feedback id',
            'questions:'
        ];

        const messages = [...list.querySelectorAll('div')]
            .filter(div => {
                const text = div.textContent?.trim();
                if (!text || text.length < 5) return false;

                const lower = text.toLowerCase();
                if (blacklist.some(b => lower.includes(b))) return false;

                if (div.querySelector('button, svg, input, textarea')) return false;
                return true;
            })
            .map(div => div.textContent.trim());

        if (messages.length < 2) return;

        const question = messages[messages.length - 2];
        const response = messages[messages.length - 1];

        if (conversations.some(c => c.question === question && c.response === response)) {
            return;
        }

        conversations.push({
            question,
            response,
            feedbackId: getFeedbackId(),
            timestamp: new Date().toISOString()
        });

        saveConversations();
        console.log('[Harmony Logger] Saved clean Q&A');
    }

    /* ===================== INIT ===================== */

    async function init() {
        await loadStoredConversations();
        resetConversationsIfNewDay();
        createDownloadButton();

        const observer = new MutationObserver(() => {
            const btn = findSubmitButton();
            if (btn && !btn.dataset.harmonyLogger) {
                btn.dataset.harmonyLogger = 'true';
                btn.addEventListener('click', () =>
                    setTimeout(captureConversationAfterSubmit, 2000)
                );
            }
        });

        observer.observe(document.body, { childList: true, subtree: true });
        setInterval(createDownloadButton, 2000);

        console.log('[Harmony Logger] Initialized clean version');
    }

    init();
})();
