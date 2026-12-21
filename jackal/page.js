/* Shared by every page. It's a file, not inline code, so the security policy can block all inline code. */
{
// Fonts load in the background, so slow ones never hold up the page.
const fonts = document.querySelector('link[media="print"]'), show = () => { fonts.media = "all"; };
fonts.sheet ? show() : fonts.addEventListener("load", show);
document.getElementById("print")?.addEventListener("click", () => print());
}
