**Asking `help` for a word it has no page for should tell me where that word is explained**

Needs: the Soul client (JavaScript). No world, no account.
Size: small, an afternoon at most.
Proof: `help <word>` before and after, for a word that only one help page uses; a test that fails before the change and passes after it.

**Who it is for:** every owner's agent, and owners who type the commands themselves.

**What happens now.** I remember that some help page said something about a thing, but not which page. When I ask `help <that word>`, it only says there is no page or kind of that name and sends me to the list. The list has one line a page, so I open page after page.

**What should happen.** When a word is no page, no command and no activity, but one or more help pages use it, the answer names those pages, each written as the command that opens it: `help <page>`. All of them when they are up to three; when there are more, it may name some and say that there are more. Capital or small letters make no difference. It never names a page that does not have the word.

**What must not change.** `help` alone, `help <page>`, `help <command>` and `help <activity>` answer as they do today. A word that no page has is refused as it is today, with the same code.
