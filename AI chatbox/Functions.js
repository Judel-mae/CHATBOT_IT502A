const chat = document.querySelector('.chat-messages');
const input = document.getElementById('userInput');
const sendBtn = document.getElementById('sendButton');

const _config = {
    openAI_api: 'https://alcuino-chatbot.azurewebsites.net/api/OpenAIProxy',
    openAI_model: 'gpt-4o-mini',
    // We update the instruction here to encourage Markdown output, 
    // though the provided code didn't change it.
    ai_instruction: 'You are a friendly chatbot that remembers the ongoing conversation and responds naturally. Output markdown.'
};

// Session memory (resets when page reloads)
let sessionHistory = [];

// Load previous visible messages (localStorage)
window.addEventListener('load', () => {
    const savedChats = JSON.parse(localStorage.getItem('chatHistory')) || [];
    savedChats.forEach(msg => {
        // We use the content directly which is now saved as HTML/Markdown
        const el = makeMsgElement(msg.content, msg.isAI);
        el.innerHTML = msg.content;
    });
    chat.scrollTop = chat.scrollHeight;
});

function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ⭐ FIX: This function now uses marked.parse to render Markdown to HTML.
function formatAIText(text) {
    if (!text) return '<p class="mb-0">[no response]</p>';
    return marked.parse(text); // << REPLACEMENT
}

async function safeParseResponse(res) {
    const raw = await res.text();
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch (e) {
        throw new Error('Invalid JSON: ' + raw.slice(0, 300));
    }
}

function makeMsgElement(contentHtml, isAI) {
    const wrapper = document.createElement('div');
    wrapper.className = isAI ? 'ai-message' : 'user-message';
    // When creating a new AI element, we treat the content as HTML
    if (isAI) wrapper.innerHTML = contentHtml;
    else wrapper.textContent = contentHtml;
    
    chat.appendChild(wrapper);
    chat.scrollTop = chat.scrollHeight;
    return wrapper;
}

// Save visible chat to localStorage
function saveChat(content, isAI) {
    const savedChats = JSON.parse(localStorage.getItem('chatHistory')) || [];
    savedChats.push({ content, isAI });
    localStorage.setItem('chatHistory', JSON.stringify(savedChats));
}

async function onSend() {
    if (!input || !sendBtn) return;

    const txt = input.value.trim();
    if (!txt) return;

    makeMsgElement(txt, false);
    saveChat(txt, false);

    sessionHistory.push({ role: "user", content: txt }); // Store in session

    input.value = '';

    const aiEl = makeMsgElement('<em>Thinking…</em>', true);
    sendBtn.disabled = true;
    input.disabled = true;

    try {
        // Include ongoing conversation context
        const context = sessionHistory.map(msg => `${msg.role === 'user' ? 'User' : 'AI'}: ${msg.content}`).join('\n');
        
        const body = {
            model: _config.openAI_model,
            input: `${_config.ai_instruction}\n\nConversation so far:\n${context}\n\nContinue naturally:`
        };

        const res = await fetch(_config.openAI_api, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });

        if (!res.ok) {
            const raw = await res.text();
            throw new Error(`API ${res.status}: ${raw || res.statusText}`);
        }

        const j = await safeParseResponse(res) || {};
        let out = '';

        if (j.output_text) out = j.output_text;
        else if (Array.isArray(j.output) && j.output.length) {
            out = j.output.map(o => {
                if (typeof o === 'string') return o;
                if (o.content && Array.isArray(o.content)) return o.content.map(c => c.text || '').join('');
                return JSON.stringify(o);
            }).join('\n');
        } else if (j.choices && j.choices[0]) out = j.choices[0].message?.content || JSON.stringify(j);
        else out = JSON.stringify(j);

        // ⭐ FIX: Convert markdown output to HTML using marked.parse()
        const html = marked.parse(out);
        aiEl.innerHTML = html; 
        
        // ⭐ FIX: Save the HTML output
        saveChat(html, true);
        
        sessionHistory.push({ role: "ai", content: out }); // Store AI reply

    } catch (err) {
        aiEl.innerHTML = `<p class="mb-0 text-danger">Error: ${esc(err.message)}</p>`;
        console.error(err);
    } finally {
        sendBtn.disabled = false;
        input.disabled = false;
        input.focus();
        chat.scrollTop = chat.scrollHeight;
    }
}

/* ===== EVENT LISTENERS & OPTIONAL CLEAR BUTTON ===== */

if (sendBtn) sendBtn.addEventListener('click', onSend);
if (input) input.addEventListener('keydown', e => {
    if (e.key === 'Enter') onSend();
});

// 🗑 Optional: Clear chat history
const clearBtn = document.createElement('button');
clearBtn.textContent = '🗑 Clear Chat';
clearBtn.style = 'position:absolute; top:15px; right:15px; background:#21262d; color:#fff; border:none; border-radius:8px; padding:6px 10px; cursor:pointer;';
clearBtn.onclick = () => {
    localStorage.removeItem('chatHistory');
    sessionHistory = []; // also clear in-memory
    chat.innerHTML = '<div id="AIresponse">Hi — I\'m your chatbot, here to serve you 🤖</div>';
};
document.getElementById('chatbox').appendChild(clearBtn);