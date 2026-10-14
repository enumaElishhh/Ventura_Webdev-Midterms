"use strict";

const DB = (function () {

	const PREFIX = "alawabalo_";

	const TOPICS = ["General", "Privacy", "Tech", "Art", "Music", "Life", "Questions"];

	function read(key, fallback) {
		try {
			const raw = localStorage.getItem(PREFIX + key);
			return raw === null ? fallback : JSON.parse(raw);
		} catch (e) {
			return fallback;
		}
	}

	function write(key, value) {
		localStorage.setItem(PREFIX + key, JSON.stringify(value));
	}

	function readSession() {
		try {
			return JSON.parse(sessionStorage.getItem(PREFIX + "session"));
		} catch (e) {
			return null;
		}
	}

	function writeSession(value) {
		sessionStorage.setItem(PREFIX + "session", JSON.stringify(value));
	}

	function makeId() {
		return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
	}

	async function hashPassword(password, salt) {
		const enc = new TextEncoder();
		if (window.crypto && crypto.subtle) {
			const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
			const bits = await crypto.subtle.deriveBits(
				{ name: "PBKDF2", salt: enc.encode(salt), iterations: 100000, hash: "SHA-256" },
				key,
				256
			);
			return Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, "0")).join("");
		}
		let h = 5381;
		for (const b of enc.encode(salt + ":" + password)) h = ((h << 5) + h + b) >>> 0;
		return "weak-" + h.toString(16);
	}

	function makeSalt() {
		const arr = new Uint8Array(16);
		crypto.getRandomValues(arr);
		return Array.from(arr).map(b => b.toString(16).padStart(2, "0")).join("");
	}

	function getUsers() { return read("users", []); }

	function getUserById(id) {
		return getUsers().find(u => u.id === id) || null;
	}

	function getUserByName(username) {
		const name = String(username || "").toLowerCase();
		return getUsers().find(u => u.username.toLowerCase() === name) || null;
	}

	async function signup(username, password, displayName) {
		username = String(username || "").trim();
		displayName = String(displayName || "").trim() || username;

		if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
			return { ok: false, error: "Username must be 3-20 characters: letters, numbers or underscore." };
		}
		if (password.length < 8) {
			return { ok: false, error: "Password must be at least 8 characters." };
		}
		if (getUserByName(username)) {
			return { ok: false, error: "That username is already taken." };
		}

		const salt = makeSalt();
		const user = {
			id: makeId(),
			username: username,
			displayName: displayName.slice(0, 40),
			bio: "",
			isPrivate: false,
			salt: salt,
			passHash: await hashPassword(password, salt),
			createdAt: Date.now()
		};
		const users = getUsers();
		users.push(user);
		write("users", users);
		writeSession(user.id);
		return { ok: true, user: user };
	}

	async function login(username, password) {
		const user = getUserByName(username);
		const fail = { ok: false, error: "Wrong username or password." };
		if (!user) return fail;
		const hash = await hashPassword(password, user.salt);
		if (hash !== user.passHash) return fail;
		writeSession(user.id);
		return { ok: true, user: user };
	}

	function logout() { writeSession(null); }

	function currentUser() {
		const id = readSession();
		return id ? getUserById(id) : null;
	}

	function updateUser(id, changes) {
		const users = getUsers();
		const user = users.find(u => u.id === id);
		if (!user) return null;
		Object.assign(user, changes);
		write("users", users);
		return user;
	}

	function deleteUser(id) {
		write("users", getUsers().filter(u => u.id !== id));

		const posts = getAllPosts().filter(p => p.authorId !== id);
		posts.forEach(p => { delete p.votes[id]; });
		write("posts", posts);

		const keptPostIds = posts.map(p => p.id);
		write("comments", read("comments", []).filter(c => c.authorId !== id && keptPostIds.includes(c.postId)));

		if (readSession() === id) logout();
	}

	function getAllPosts() { return read("posts", []); }

	function canSee(post, viewerId) {
		return post.audience === "everyone" || post.authorId === viewerId;
	}

	function visiblePosts(viewerId) {
		return getAllPosts()
			.filter(p => canSee(p, viewerId))
			.sort((a, b) => b.createdAt - a.createdAt);
	}

	function postsByUser(authorId, viewerId) {
		return visiblePosts(viewerId).filter(p => p.authorId === authorId);
	}

	function getPost(id) {
		return getAllPosts().find(p => p.id === id) || null;
	}

	function addPost(authorId, topic, title, body, audience) {

		const posts = getAllPosts();
		posts.push(post);
		write("posts", posts);
		return post;
	}

	function deletePost(postId, userId) {
		const post = getPost(postId);
		if (!post || post.authorId !== userId) return false;
		write("posts", getAllPosts().filter(p => p.id !== postId));
		write("comments", read("comments", []).filter(c => c.postId !== postId));
		return true;
	}

	function vote(postId, userId, value) {
		const posts = getAllPosts();
		const post = posts.find(p => p.id === postId);
		if (!post) return;
		if (post.votes[userId] === value) delete post.votes[userId];
		else post.votes[userId] = value;
		write("posts", posts);
	}

	function score(post) {
		return Object.values(post.votes).reduce((sum, v) => sum + v, 0);
	}

	function getComments(postId) {
		return read("comments", [])
			.filter(c => c.postId === postId)
			.sort((a, b) => a.createdAt - b.createdAt);
	}

	function addComment(postId, authorId, text) {
		const comments = read("comments", []);
		comments.push({
			id: makeId(),
			postId: postId,
			authorId: authorId,
			text: String(text).trim().slice(0, 500),
			createdAt: Date.now()
		});
		write("comments", comments);
	}

	function deleteComment(commentId, userId) {
		const comments = read("comments", []);
		const c = comments.find(x => x.id === commentId);
		if (!c || c.authorId !== userId) return;
		write("comments", comments.filter(x => x.id !== commentId));
	}

	function commentsByUser(authorId, viewerId) {
		return read("comments", [])
			.filter(c => c.authorId === authorId)
			.filter(c => { const p = getPost(c.postId); return p && canSee(p, viewerId); })
			.sort((a, b) => b.createdAt - a.createdAt);
	}

	function userScore(authorId) {
		return getAllPosts()
			.filter(p => p.authorId === authorId && p.audience === "everyone")
			.reduce((sum, p) => sum + score(p), 0);
	}

	function exportUser(userId) {
		const user = Object.assign({}, getUserById(userId));
		delete user.salt;
		delete user.passHash;
		return {
			exportedAt: new Date().toISOString(),
			profile: user,
			posts: getAllPosts().filter(p => p.authorId === userId),
			comments: read("comments", []).filter(c => c.authorId === userId)
		};
	}

	function wipeAll() {
		Object.keys(localStorage)
			.filter(k => k.startsWith(PREFIX))
			.forEach(k => localStorage.removeItem(k));
		sessionStorage.removeItem(PREFIX + "session");
	}

	return {
		TOPICS,
		signup, login, logout, currentUser,
		getUserById, getUserByName, updateUser, deleteUser,
		visiblePosts, postsByUser, getPost, addPost, deletePost, vote, score,
		getComments, addComment, deleteComment, commentsByUser, userScore,
		exportUser, wipeAll
	};
})();