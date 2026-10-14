"use strict";

(function () {

	const body = document.body;
	const PAGE = body.dataset.page;
	const AUTH = body.dataset.auth || "any";
	const ROOT = body.dataset.root || "";

	if (typeof DB === "undefined") {
		const warn = document.createElement("p");
		warn.style.cssText = "background:#ffe3dc;border:1px solid #b22222;padding:10px;margin:0;";
		warn.textContent = "db.js did not load. Check that src/js/db.js exists and the script path is correct.";
		document.body.prepend(warn);
		return;
	}

	const user = DB.currentUser();

	if (AUTH === "required" && !user) { location.replace(ROOT + "pages/login.html"); return; }
	if (AUTH === "guest" && user) { location.replace(ROOT + "pages/feed.html"); return; }

	const $ = (sel) => document.querySelector(sel);

	function el(tag, props, ...kids) {
		const n = document.createElement(tag);
		for (const [k, v] of Object.entries(props || {})) {
			if (k === "class") n.className = v;
			else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
			else n.setAttribute(k, v);
		}
		kids.flat().forEach(c => {
			if (c === null || c === undefined || c === false) return;
			n.append(c.nodeType ? c : document.createTextNode(c));
		});
		return n;
	}

	function showMessage(text, type) {
		const box = $("#message");
		if (!box) return;
		box.textContent = text;
		box.className = "message " + type;
		box.hidden = false;
	}

	function timeAgo(ts) {
		const s = Math.floor((Date.now() - ts) / 1000);
		if (s < 60) return "just now";
		if (s < 3600) return Math.floor(s / 60) + " min ago";
		if (s < 86400) return Math.floor(s / 3600) + " h ago";
		return Math.floor(s / 86400) + " d ago";
	}

	function fillSelect(select, options) {
		select.replaceChildren(...options.map(o => el("option", { value: o.value }, o.label)));
	}

	function authorLink(authorId) {
		const a = DB.getUserById(authorId);
		if (!a) return el("span", {}, "[deleted]");
		return el("a", { href: ROOT + "pages/profile.html?u=" + encodeURIComponent(a.username) }, "@" + a.username);
	}

	function renderChrome() {
		const links = el("nav", { id: "nav_links" });
		if (user) {
			links.append(
				el("a", { href: ROOT + "pages/feed.html" }, "Feed"),
				el("a", { href: ROOT + "pages/about.html" }, "About"),
				el("a", { href: ROOT + "pages/profile.html" }, "@" + user.username),
				el("a", { href: "#", onclick: (e) => { e.preventDefault(); DB.logout(); location.href = ROOT + "index.html"; } }, "Log out")
			);
		} else {
			links.append(
				el("a", { href: ROOT + "pages/about.html" }, "About"),
				el("a", { class: "btn btn_outline", href: ROOT + "pages/login.html" }, "Log in"),
				el("a", { class: "btn btn_orange", href: ROOT + "pages/signup.html" }, "Sign up")
			);
		}
		$("#top_bar").replaceChildren(
			el("a", { id: "logo", href: ROOT + (user ? "pages/feed.html" : "index.html") }, "AlaWabalo"),
			links
		);

		$("#site_footer").replaceChildren(
			"AlaWabalo - your data stays on your device. ",
			el("a", { href: ROOT + "pages/about.html" }, "About"),
			el("a", { href: ROOT + "pages/privacy.html" }, "Privacy")
		);
	}

	function postCard(post, full, onChange) {
		const myVote = post.votes[user.id] || 0;

		const up = el("button", {
			class: "vote_btn" + (myVote === 1 ? " active_up" : ""),
			type: "button", "aria-label": "Upvote",
			onclick: () => { DB.vote(post.id, user.id, 1); onChange(); }
		}, "\u25B2");
		const down = el("button", {
			class: "vote_btn" + (myVote === -1 ? " active_down" : ""),
			type: "button", "aria-label": "Downvote",
			onclick: () => { DB.vote(post.id, user.id, -1); onChange(); }
		}, "\u25BC");

		const postUrl = ROOT + "pages/post.html?id=" + encodeURIComponent(post.id);
		const title = full
			? el("h2", { class: "post_title" }, post.title)
			: el("a", { class: "post_title", href: postUrl }, post.title);

		const footer = el("div", { class: "post_footer" },
			el("a", { href: postUrl }, DB.getComments(post.id).length + " comments")
		);
		if (post.authorId === user.id) {
			footer.append(el("button", {
				class: "small_btn", type: "button",
				onclick: () => {
					if (!confirm("Delete this post?")) return;
					DB.deletePost(post.id, user.id);
					if (full) location.href = ROOT + "pages/feed.html"; else onChange();
				}
			}, "Delete"));
		}

		return el("article", { class: "post_card" },
			el("div", { class: "vote_col" }, up, el("span", { class: "score" }, String(DB.score(post))), down),
			el("div", { class: "post_main" },
				el("div", { class: "post_meta" },
					"#" + post.topic + " \u00B7 Posted by ", authorLink(post.authorId),
					" \u00B7 " + timeAgo(post.createdAt),
					post.audience === "me" ? " \u00B7 Only me" : ""),
				title,
				post.body ? el("div", { class: "post_body" }, post.body) : null,
				footer
			)
		);
	}

	function drawPosts(container, posts, emptyText, onChange) {
		container.replaceChildren(...(posts.length
			? posts.map(p => postCard(p, false, onChange))
			: [el("p", { class: "muted center" }, emptyText)]));
	}

	const pages = {

		home() {
			if (!user) return;
			$("#hero .row").replaceChildren(
				el("a", { class: "btn btn_orange", href: "pages/feed.html" }, "Go to your feed")
			);
		},

		signup() {
			$("#signup_form").addEventListener("submit", async (e) => {
				e.preventDefault();
				const pass = $("#password").value;
				if (pass !== $("#confirm").value) return showMessage("Passwords do not match.", "error");
				const agree = $("#agree");
				if (agree && !agree.checked) return showMessage("Please agree to the privacy terms.", "error");
				const res = await DB.signup($("#username").value, pass, $("#display_name").value);
				if (!res.ok) return showMessage(res.error, "error");
				location.href = ROOT + "pages/feed.html";
			});
		},

		login() {
			$("#login_form").addEventListener("submit", async (e) => {
				e.preventDefault();
				const res = await DB.login($("#username").value, $("#password").value);
				if (!res.ok) return showMessage(res.error, "error");
				location.href = ROOT + "pages/feed.html";
			});
		},

		feed() {
			fillSelect($("#post_topic"), DB.TOPICS.map(t => ({ value: t, label: t })));
			fillSelect($("#topic_filter"), [{ value: "all", label: "All topics" }]
				.concat(DB.TOPICS.map(t => ({ value: t, label: t }))));

			function render() {
				const topic = $("#topic_filter").value;
				const posts = DB.visiblePosts(user.id).filter(p => topic === "all" || p.topic === topic);
				drawPosts($("#post_list"), posts, "No posts here yet. Be the first!", render);
			}

			$("#topic_filter").addEventListener("change", render);
			$("#post_form").addEventListener("submit", (e) => {
				e.preventDefault();
				const audience = document.querySelector('input[name="audience"]:checked').value;
				DB.addPost(user.id, $("#post_topic").value, $("#post_title").value, $("#post_body").value, audience);
				e.target.reset();
				render();
			});
			render();
		},

		post() {
			const id = new URLSearchParams(location.search).get("id");
			const post = DB.getPost(id);

			if (!post || (post.audience === "me" && post.authorId !== user.id)) {
				$("#post_detail").replaceChildren(el("p", { class: "card" }, "This post does not exist or is private."));
				$("#comment_box").hidden = true;
				return;
			}

			function render() {
				$("#post_detail").replaceChildren(postCard(DB.getPost(id), true, render));

				const comments = DB.getComments(id);
				$("#comment_count").textContent = comments.length + (comments.length === 1 ? " comment" : " comments");
				$("#comment_list").replaceChildren(...comments.map(c => el("div", { class: "comment" },
					el("div", { class: "post_meta" }, authorLink(c.authorId), " \u00B7 " + timeAgo(c.createdAt)),
					el("div", { class: "post_body" }, c.text),
					c.authorId === user.id
						? el("button", { class: "small_btn", type: "button", onclick: () => { DB.deleteComment(c.id, user.id); render(); } }, "Delete")
						: null
				)));
			}

			$("#comment_form").addEventListener("submit", (e) => {
				e.preventDefault();
				DB.addComment(id, user.id, $("#comment_text").value);
				e.target.reset();
				render();
			});
			render();
		},

		profile() {
			const name = new URLSearchParams(location.search).get("u");
			const target = name ? DB.getUserByName(name) : user;

			if (!target) {
				$("#box_profile_header").replaceChildren(el("p", { class: "card" }, "User not found."));
				$("#row_profile_stats").hidden = true;
				$("#row_tabs").hidden = true;
				return;
			}

			const own = target.id === user.id;
			const hidden = target.isPrivate && !own;

			function drawHeader(u) {
				$("#profile_avatar").textContent = u.displayName.charAt(0).toUpperCase();
				$("#profile_name").textContent = u.displayName;
				$("#profile_handle").textContent = "@" + u.username + (u.isPrivate ? " \u00B7 Private" : "");
				$("#profile_bio").textContent = hidden ? "" : (u.bio || (own ? "No bio yet." : ""));
				$("#profile_joined").textContent = hidden ? "" :
					"Joined " + new Date(u.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" });
			}
			drawHeader(target);

			if (hidden) {
				$("#row_profile_stats").hidden = true;
				$("#row_tabs").hidden = true;
				$("#profile_comments").hidden = true;
				$("#profile_posts").replaceChildren(el("p", { class: "muted" }, "This profile is private."));
				return;
			}

			function renderStats() {
				$("#stat_posts").textContent = DB.postsByUser(target.id, user.id).length;
				$("#stat_comments").textContent = DB.commentsByUser(target.id, user.id).length;
				$("#stat_score").textContent = DB.userScore(target.id);
			}

			function renderPosts() {
				drawPosts($("#profile_posts"), DB.postsByUser(target.id, user.id), "No posts yet.", refresh);
			}

			function renderComments() {
				const list = DB.commentsByUser(target.id, user.id);
				$("#profile_comments").replaceChildren(...(list.length
					? list.map(c => {
						const p = DB.getPost(c.postId);
						return el("div", { class: "card" },
							el("div", { class: "post_meta" }, "On ",
								el("a", { href: ROOT + "pages/post.html?id=" + encodeURIComponent(c.postId) }, p ? p.title : "[deleted]"),
								" \u00B7 " + timeAgo(c.createdAt)),
							el("div", { class: "post_body" }, c.text));
					})
					: [el("p", { class: "muted center" }, "No comments yet.")]));
			}

			function refresh() { renderStats(); renderPosts(); renderComments(); }
			refresh();

			function showTab(which) {
				$("#tab_posts").classList.toggle("active_tab", which === "posts");
				$("#tab_comments").classList.toggle("active_tab", which === "comments");
				$("#profile_posts").hidden = which !== "posts";
				$("#profile_comments").hidden = which !== "comments";
			}
			$("#tab_posts").addEventListener("click", () => showTab("posts"));
			$("#tab_comments").addEventListener("click", () => showTab("comments"));
			showTab("posts");

			if (!own) return;

			$("#edit_btn").hidden = false;
			$("#box_danger_zone").hidden = false;

			function closeForm() {
				$("#edit_form").hidden = true;
				$("#edit_btn").hidden = false;
			}

			$("#edit_btn").addEventListener("click", () => {
				const me = DB.getUserById(user.id);
				$("#edit_name").value = me.displayName;
				$("#edit_bio").value = me.bio;
				$("#edit_private").checked = me.isPrivate;
				$("#message").hidden = true;
				$("#edit_form").hidden = false;
				$("#edit_btn").hidden = true;
			});

			$("#cancel_edit").addEventListener("click", closeForm);

			$("#edit_form").addEventListener("submit", (e) => {
				e.preventDefault();
				const u = DB.updateUser(user.id, {
					displayName: $("#edit_name").value.trim() || user.username,
					bio: $("#edit_bio").value.trim(),
					isPrivate: $("#edit_private").checked
				});
				drawHeader(u);
				closeForm();
				showMessage("Profile saved.", "success");
			});
		},

		privacy() {
			const exportBtn = $("#export_btn");
			if (user) {
				exportBtn.hidden = false;
				exportBtn.addEventListener("click", () => {
					const blob = new Blob([JSON.stringify(DB.exportUser(user.id), null, 2)], { type: "application/json" });
					const a = el("a", { href: URL.createObjectURL(blob), download: "alawabalo-" + user.username + ".json" });
					a.click();
					URL.revokeObjectURL(a.href);
				});
			}
			$("#wipe_btn").addEventListener("click", () => {
				if (!confirm("Erase ALL AlaWabalo data from this browser? This cannot be undone.")) return;
				DB.wipeAll();
				location.href = ROOT + "index.html";
			});
		}
	};

	window.deleteAccount = function () {
		if (!confirm("Delete your account and all your posts and comments? This cannot be undone.")) return;
		DB.deleteUser(user.id);
		location.href = ROOT + "index.html";
	};

	renderChrome();
	if (pages[PAGE]) pages[PAGE]();

})();