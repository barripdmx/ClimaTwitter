const follow = document.getElementById("follow");
follow.href = `https://x.com/${encodeURIComponent(FOLLOW_HANDLE)}`;
follow.textContent = `Seguir a @${FOLLOW_HANDLE}`;
document.getElementById("skip").onclick = () => window.close();
