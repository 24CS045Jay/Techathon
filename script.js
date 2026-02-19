// Frontend logic for Student Behavior Dashboard
const API_BASE = '';

let socket;
let behaviorChart, engagementChart;
let behaviorCounts = { reading: 0, writing: 0, discussion: 0, sleeping: 0 };
let engagementSamples = [];

function initSocket() {
	socket = io();
	socket.on('connect', () => console.log('Socket connected', socket.id));
	socket.on('prediction', (data) => {
		handlePrediction(data);
	});
}

function handlePrediction(p) {
	// normalize keys
	const b = p.behaviorType?.toLowerCase() || 'unknown';
	if (behaviorCounts[b] !== undefined) behaviorCounts[b]++;
	engagementSamples.push({ t: p.timestamp || Date.now(), v: Number(p.engagementScore || 0) });
	if (engagementSamples.length > 100) engagementSamples.shift();
	updateCharts();
	drawHeatmap();
}

function fetchInitialData() {
	fetch('/api/data')
		.then(r => r.json())
		.then(rows => {
			rows.forEach(r => handlePrediction(r));
		}).catch(err => console.warn('fetch /api/data', err));
}

function buildCharts() {
	const bctx = document.getElementById('behaviorChart').getContext('2d');
	behaviorChart = new Chart(bctx, {
		type: 'bar',
		data: {
			labels: ['Reading', 'Writing', 'Discussion', 'Sleeping'],
			datasets: [{ label: 'Occurrences', data: [0,0,0,0], backgroundColor: ['#2563eb','#10b981','#f59e0b','#ef4444'] }]
		},
		options: { responsive: true }
	});

	const ectx = document.getElementById('engagementChart').getContext('2d');
	engagementChart = new Chart(ectx, {
		type: 'line',
		data: { labels: [], datasets: [{ label: 'Engagement', data: [], borderColor: '#2563eb', tension: 0.3 }] },
		options: { responsive: true, scales: { x: { display: false } } }
	});
}

function updateCharts() {
	behaviorChart.data.datasets[0].data = [behaviorCounts.reading, behaviorCounts.writing, behaviorCounts.discussion, behaviorCounts.sleeping];
	behaviorChart.update();

	engagementChart.data.labels = engagementSamples.map(s => new Date(s.t).toLocaleTimeString());
	engagementChart.data.datasets[0].data = engagementSamples.map(s => s.v);
	engagementChart.update();

	// engagement percent
	const avg = engagementSamples.length ? Math.round(engagementSamples.reduce((a,b)=>a+b.v,0)/engagementSamples.length) : 0;
	document.getElementById('engagementPercent').textContent = avg + '%';
}

function startVideoPreview() {
	const video = document.getElementById('videoPreview');
	if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
		navigator.mediaDevices.getUserMedia({ video: true, audio: false })
			.then(stream => { video.srcObject = stream; })
			.catch(() => { video.poster = ''; });
	}
}

function drawHeatmap() {
	const canvas = document.getElementById('heatmapCanvas');
	if (!canvas) return;
	const ctx = canvas.getContext('2d');
	ctx.clearRect(0,0,canvas.width,canvas.height);
	const w = canvas.width, h = canvas.height;
	const buckets = 24; // last 24 samples
	const recent = engagementSamples.slice(-buckets);
	recent.forEach((s,i) => {
		const intensity = Math.min(1, s.v/100);
		ctx.fillStyle = `rgba(${Math.round(255*(1-intensity))},${Math.round(100+155*intensity)},${Math.round(50+100*(1-intensity))},1)`;
		const bw = w / buckets;
		ctx.fillRect(i*bw, 0, bw-2, h);
	});
}

function setupAuthAndExport() {
	const loginForm = document.getElementById('loginForm');
	loginForm.addEventListener('submit', async (e) => {
		e.preventDefault();
		const username = document.getElementById('username').value;
		const password = document.getElementById('password').value;
		try {
			const res = await fetch('/api/auth/login', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ username, password }) });
			const j = await res.json();
			if (j.token) { localStorage.setItem('token', j.token); alert('Logged in'); }
			else alert('Login failed');
		} catch (err) { console.error(err); alert('Login error'); }
	});

	document.getElementById('exportCsv').addEventListener('click', async () => {
		const token = localStorage.getItem('token');
		try {
			const res = await fetch('/api/export', { headers: token ? { 'Authorization': 'Bearer '+token } : {} });
			if (!res.ok) { alert('Export failed. Login as admin.'); return; }
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a'); a.href = url; a.download = 'behavior_report.csv'; document.body.appendChild(a); a.click(); a.remove();
		} catch (err) { console.error(err); alert('Export error'); }
	});
}

window.addEventListener('DOMContentLoaded', () => {
	buildCharts();
	initSocket();
	fetchInitialData();
	startVideoPreview();
	setupAuthAndExport();
	initNavigation();
});

// expose handlePrediction for demo use
window.handlePrediction = handlePrediction;

/* Navigation helpers: smooth scroll offset (fixed header), active link, hamburger */
function initNavigation() {
	const header = document.querySelector('header') || document.querySelector('.navbar');
	const headerHeight = () => (header ? header.getBoundingClientRect().height : 0);
	const links = Array.from(document.querySelectorAll('.nav-link'));
	const hamburger = document.querySelector('.hamburger');
	const navMenu = document.querySelector('.nav-menu');

	// click -> scroll with offset
	links.forEach(a => {
		a.addEventListener('click', (e) => {
			const href = a.getAttribute('href');
			if (!href || !href.startsWith('#')) return;
			e.preventDefault();
			const target = document.querySelector(href);
			if (!target) return;
			const top = target.getBoundingClientRect().top + window.scrollY - headerHeight() - 8;
			window.scrollTo({ top, behavior: 'smooth' });
			// close mobile menu
			if (navMenu && navMenu.classList.contains('open')) {
				navMenu.classList.remove('open');
				if (hamburger) hamburger.classList.remove('active');
			}
		});
	});

	// hamburger toggle
	if (hamburger && navMenu) {
		hamburger.style.display = 'none';
		// show only on small screens via media query; still attach listener
		hamburger.addEventListener('click', () => {
			navMenu.classList.toggle('open');
			hamburger.classList.toggle('active');
		});
		// ensure visible on small screens
		const mq = window.matchMedia('(max-width: 768px)');
		const updateHamburgerVisibility = () => { hamburger.style.display = mq.matches ? 'flex' : 'none'; };
		updateHamburgerVisibility();
		mq.addEventListener('change', updateHamburgerVisibility);
	}

	// highlight active link on scroll
	const sections = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
	function onScroll() {
		const fromTop = window.scrollY + headerHeight() + 12;
		let current = sections[0];
		for (const sec of sections) {
			if (sec.offsetTop <= fromTop) current = sec;
		}
		links.forEach(a => a.classList.toggle('active', current && a.getAttribute('href') === ('#' + current.id)));
	}
	window.addEventListener('scroll', onScroll, { passive: true });
	onScroll();
}
