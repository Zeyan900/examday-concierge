document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const apiWarningBanner = document.getElementById('api-warning-banner');
    const modelBadge = document.getElementById('model-badge');
    const statusDot = document.getElementById('status-dot');
    const chatStatus = document.getElementById('chat-status');
    const chatMessages = document.getElementById('chat-messages');
    const chatInputForm = document.getElementById('chat-input-form');
    const chatInput = document.getElementById('chat-input');
    const consoleLog = document.getElementById('console-log');
    
    // Intake Form & Plan Containers
    const intakeFormContainer = document.getElementById('intake-form-container');
    const intakeForm = document.getElementById('intake-form');
    const planDashboardContainer = document.getElementById('plan-dashboard-container');
    const btnResetPlan = document.getElementById('btn-reset-plan');
    
    // Progress Bar Elements
    const progressBarFill = document.getElementById('progress-bar-fill');
    const progressPercentage = document.getElementById('progress-percentage');
    const progressDetails = document.querySelector('.progress-details-text');
    const topicListItems = document.querySelectorAll('.topic-item');

    // Right Tab Elements
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');
    const schedulePlaceholder = document.getElementById('schedule-placeholder');
    const scheduleList = document.getElementById('schedule-list');

    // State Variables
    let isApiKeyConfigured = false;
    let currentModel = 'unknown';

    // Helper: Add Log to Reasoning Console
    function addConsoleLog(text, type = 'info') {
        const line = document.createElement('div');
        line.className = `console-line ${type}-line`;
        
        const timestamp = new Date().toLocaleTimeString();
        line.innerText = `[${timestamp}] [${type.toUpperCase()}] ${text}`;
        
        consoleLog.appendChild(line);
        consoleLog.scrollTop = consoleLog.scrollHeight;
    }

    // Helper: Simple Markdown Parser
    function formatMessageText(text) {
        // Escape HTML
        let formatted = text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");

        // Fenced code blocks
        formatted = formatted.replace(/```([\s\S]*?)```/g, (match, code) => {
            return `<pre><code>${code.trim()}</code></pre>`;
        });

        // Inline code
        formatted = formatted.replace(/`([^`]+)`/g, '<code>$1</code>');

        // Bold text
        formatted = formatted.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

        // Line breaks
        formatted = formatted.replace(/\n/g, '<br>');

        return formatted;
    }

    // Check Configuration & Fetch Active Plan on Load
    async function init() {
        await checkConfiguration();
        await fetchActivePlan();
    }

    async function checkConfiguration() {
        try {
            const res = await fetch('/api/config');
            if (!res.ok) throw new Error('Failed to fetch config');
            
            const data = await res.json();
            isApiKeyConfigured = data.api_key_configured;
            currentModel = data.model;

            if (isApiKeyConfigured) {
                apiWarningBanner.classList.add('hidden');
                modelBadge.innerText = `Model: ${currentModel}`;
                statusDot.className = 'status-indicator-dot online';
                addConsoleLog(`Gemini API connection ready. Running model: ${currentModel}`, 'info');
            } else {
                apiWarningBanner.classList.remove('hidden');
                modelBadge.innerText = 'Model: Config Missing';
                statusDot.className = 'status-indicator-dot offline';
                addConsoleLog('Warning: GEMINI_API_KEY is not configured. Backend calls will fail.', 'error');
            }
        } catch (err) {
            console.error(err);
            statusDot.className = 'status-indicator-dot offline';
            modelBadge.innerText = 'Model: Offline';
            addConsoleLog(`Failed to communicate with backend server: ${err.message}`, 'error');
        }
    }

    async function fetchActivePlan() {
        try {
            const res = await fetch('/api/plan');
            if (!res.ok) throw new Error('Failed to fetch active plan');
            const data = await res.json();
            
            if (data && data.plan && data.plan.length > 0) {
                renderPlan(data);
                addConsoleLog('Loaded active revision plan from local state.', 'info');
            } else {
                showIntakeForm();
            }
        } catch (err) {
            console.error(err);
            addConsoleLog(`Error fetching plan state: ${err.message}`, 'error');
        }
    }

    // Tab Switching Logic
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTabId = btn.getAttribute('data-tab');
            
            // Toggle active buttons
            tabButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            // Toggle active contents
            tabContents.forEach(content => {
                if (content.id === targetTabId) {
                    content.classList.add('active');
                } else {
                    content.classList.remove('active');
                }
            });
            
            addConsoleLog(`Switched tab to: ${btn.innerText.trim()}`, 'info');
        });
    });

    // Helper: Show/Hide intake form vs dashboard
    function showIntakeForm() {
        intakeFormContainer.classList.remove('hidden');
        planDashboardContainer.classList.add('hidden');
        btnResetPlan.classList.add('hidden');
        schedulePlaceholder.classList.remove('hidden');
        scheduleList.classList.add('hidden');
        
        // Reset syllabus to Pending
        topicListItems.forEach(item => {
            const badge = item.querySelector('.topic-status');
            badge.className = 'topic-status badge status-pending';
            badge.innerText = 'Pending';
            badge.style.borderColor = '';
        });
    }

    function renderPlan(planState) {
        intakeFormContainer.classList.add('hidden');
        planDashboardContainer.classList.remove('hidden');
        btnResetPlan.classList.remove('hidden');
        schedulePlaceholder.classList.add('hidden');
        scheduleList.classList.remove('hidden');

        // Populate Day-by-Day Cards
        scheduleList.innerHTML = '';
        const plan = planState.plan;
        
        plan.forEach(day => {
            const card = document.createElement('div');
            card.className = `schedule-card ${day.completed ? 'completed' : ''}`;
            card.id = `day-card-${day.day}`;

            card.innerHTML = `
                <div class="day-badge-container">
                    <span class="day-num">${day.day}</span>
                    <span class="day-lbl">Day</span>
                </div>
                <div class="schedule-details">
                    <div class="schedule-top-row">
                        <span class="schedule-topic-name">${day.topic}</span>
                        <div class="schedule-meta-badges">
                            ${day.is_weak_topic ? '<span class="badge badge-weak">Weak Topic Focus</span>' : ''}
                            <span class="badge badge-hours">${day.hours} Hours</span>
                        </div>
                    </div>
                    <p class="schedule-desc">${day.coverage}</p>
                </div>
                <div class="schedule-checkbox-container">
                    <input 
                        type="checkbox" 
                        class="custom-checkbox day-complete-check" 
                        data-day="${day.day}" 
                        ${day.completed ? 'checked' : ''}
                    >
                </div>
            `;
            
            // Add Change Event Listener for Day Checkboxes
            const checkbox = card.querySelector('.day-complete-check');
            checkbox.addEventListener('change', async (e) => {
                const isChecked = e.target.checked;
                const dayNum = parseInt(e.target.getAttribute('data-day'));
                
                addConsoleLog(`Updating Day ${dayNum} status to ${isChecked ? 'COMPLETED' : 'PENDING'}...`, 'info');
                
                try {
                    const res = await fetch('/api/update_day_status', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ day: dayNum, completed: isChecked })
                    });
                    
                    if (!res.ok) throw new Error('Failed to update status');
                    
                    const updatedState = await res.json();
                    
                    // Visually update the card
                    if (isChecked) {
                        card.classList.add('completed');
                    } else {
                        card.classList.remove('completed');
                    }
                    
                    // Update overall dashboard metrics
                    updateMetrics(updatedState);
                    addConsoleLog(`Day ${dayNum} successfully updated.`, 'info');
                } catch (err) {
                    e.target.checked = !isChecked; // Revert checkbox
                    console.error(err);
                    addConsoleLog(`Failed to update day status: ${err.message}`, 'error');
                }
            });

            scheduleList.appendChild(card);
        });

        // Initial Metrics Update
        updateMetrics(planState);
    }

    function updateMetrics(planState) {
        const plan = planState.plan;
        const totalDays = plan.length;
        const completedDays = plan.filter(d => d.completed).length;
        const percentage = totalDays > 0 ? Math.round((completedDays / totalDays) * 100) : 0;
        
        // Update Progress Bar
        progressBarFill.style.width = `${percentage}%`;
        progressPercentage.innerText = `${percentage}%`;

        // Update Progress Details text
        const weakTopics = planState.weak_topics || [];
        const masteredTopicsCount = getMasteredTopicsCount(plan);
        progressDetails.innerText = `Day ${completedDays} of ${totalDays} • ${masteredTopicsCount} of 5 topics mastered`;

        // Update Left Syllabus Checklist statuses
        const activeDay = plan.find(d => !d.completed);
        
        topicListItems.forEach(item => {
            const topicName = item.getAttribute('data-topic');
            const badge = item.querySelector('.topic-status');
            
            const daysForTopic = plan.filter(d => d.topic === topicName);
            
            if (daysForTopic.length === 0) {
                // Topic not in the schedule at all
                badge.className = 'topic-status badge status-pending';
                badge.innerText = 'Pending';
                badge.style.borderColor = '';
            } else {
                const allDone = daysForTopic.every(d => d.completed);
                if (allDone) {
                    badge.className = 'topic-status badge status-passed';
                    badge.innerText = 'Mastered';
                    badge.style.borderColor = '';
                } else if (activeDay && activeDay.topic === topicName) {
                    badge.className = 'topic-status badge status-pending';
                    badge.style.borderColor = 'var(--color-primary)';
                    badge.innerText = 'Active';
                } else if (weakTopics.includes(topicName)) {
                    badge.className = 'topic-status badge status-weak';
                    badge.innerText = 'Weak';
                    badge.style.borderColor = '';
                } else {
                    badge.className = 'topic-status badge status-pending';
                    badge.innerText = 'Pending';
                    badge.style.borderColor = '';
                }
            }
        });
    }

    function getMasteredTopicsCount(plan) {
        const allTopics = ["Mechanics", "Current Electricity", "Magnetism", "Modern Physics", "Quantum Mechanics"];
        let mastered = 0;
        allTopics.forEach(topic => {
            const daysForTopic = plan.filter(d => d.topic === topic);
            if (daysForTopic.length > 0 && daysForTopic.every(d => d.completed)) {
                mastered++;
            }
        });
        return mastered;
    }

    // Intake Form Submit Event
    intakeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const days = parseInt(document.getElementById('days-input').value);
        const hours = parseFloat(document.getElementById('hours-input').value);
        
        // Get weak topics
        const weakTopicCheckboxes = document.querySelectorAll('input[name="weak-topic"]:checked');
        const weakTopics = Array.from(weakTopicCheckboxes).map(cb => cb.value);

        addConsoleLog(`Submitting revision criteria: days=${days}, hours=${hours}, weak_topics=${JSON.stringify(weakTopics)}`, 'info');
        
        // Loading state
        const submitBtn = intakeForm.querySelector('button[type="submit"]');
        const originalBtnText = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span>Planning Schedule...</span>';
        
        chatStatus.innerText = 'Thinking...';
        chatStatus.className = 'badge badge-warning';

        try {
            const response = await fetch('/api/generate_plan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    days_remaining: days,
                    hours_per_day: hours,
                    weak_topics: weakTopics
                })
            });

            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.detail || 'Plan generation failed');
            }

            const planState = await response.json();
            
            // Render the plan
            renderPlan(planState);
            
            // Print reasoning to decisions console
            addConsoleLog(`Plan successfully generated. Reasoning:\n${planState.reasoning}`, 'decision');
            
            // Reset button states
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnText;
            chatStatus.innerText = 'Idle';
            chatStatus.className = 'badge badge-normal';

            // Auto-switch to Revision Schedule tab
            document.getElementById('btn-tab-schedule').click();

        } catch (err) {
            console.error(err);
            addConsoleLog(`Failed to generate plan: ${err.message}`, 'error');
            
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnText;
            chatStatus.innerText = 'Error';
            chatStatus.className = 'badge badge-normal';
        }
    });

    // Reset Plan Event
    btnResetPlan.addEventListener('click', async () => {
        if (!confirm('Are you sure you want to reset your revision plan? This will clear all progress.')) {
            return;
        }

        addConsoleLog('Sending request to reset plan...', 'info');

        try {
            const res = await fetch('/api/reset_plan', { method: 'POST' });
            if (!res.ok) throw new Error('Reset failed');
            
            showIntakeForm();
            addConsoleLog('Revision plan reset. Ready for new input.', 'info');
            
            // Click schedule tab to reset display
            document.getElementById('btn-tab-schedule').click();
        } catch (err) {
            console.error(err);
            addConsoleLog(`Failed to reset plan: ${err.message}`, 'error');
        }
    });

    // Handle Chat Submit
    chatInputForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const prompt = chatInput.value.trim();
        if (!prompt) return;

        // Clear input field
        chatInput.value = '';
        
        // Append User Message
        appendMessage(prompt, 'user');
        chatStatus.innerText = 'Thinking...';
        chatStatus.className = 'badge badge-warning';

        // Add loading placeholder for AI response
        const loadingId = appendLoadingIndicator();
        
        addConsoleLog(`Sending prompt to Gemini API: "${prompt.substring(0, 45)}..."`, 'info');

        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: prompt })
            });

            const loadingEl = document.getElementById(loadingId);
            if (loadingEl) loadingEl.remove();

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || 'Failed to generate response');
            }

            const data = await response.json();
            
            // Append AI Response
            appendMessage(data.response, 'ai');
            
            // Append Decision Reasoning
            addConsoleLog(data.decision_reasoning, 'decision');
            
            chatStatus.innerText = 'Idle';
            chatStatus.className = 'badge badge-normal';

        } catch (err) {
            const loadingEl = document.getElementById(loadingId);
            if (loadingEl) loadingEl.remove();

            appendMessage(`Error: ${err.message}`, 'ai', true);
            addConsoleLog(`Gemini API Call Failed: ${err.message}`, 'error');
            
            chatStatus.innerText = 'Error';
            chatStatus.className = 'badge badge-normal';
        }
    });

    // Helper: Append Chat Bubble
    function appendMessage(text, sender, isError = false) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${sender}-message`;
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        
        if (sender === 'ai') {
            contentDiv.innerHTML = formatMessageText(text);
            if (isError) {
                contentDiv.style.borderColor = 'var(--color-danger)';
                contentDiv.style.color = '#f87171';
            }
        } else {
            contentDiv.textContent = text;
        }

        msgDiv.appendChild(contentDiv);
        chatMessages.appendChild(msgDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    // Helper: Append Loading indicator
    function appendLoadingIndicator() {
        const id = 'loading-' + Date.now();
        const msgDiv = document.createElement('div');
        msgDiv.className = 'message ai-message';
        msgDiv.id = id;
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        
        contentDiv.innerHTML = `
            <div class="typing-indicator">
                <div class="typing-dot"></div>
                <div class="typing-dot"></div>
                <div class="typing-dot"></div>
            </div>
        `;
        
        msgDiv.appendChild(contentDiv);
        chatMessages.appendChild(msgDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
        return id;
    }

    // Initialize the App
    init();
});
