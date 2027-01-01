const PLACE = 'member-invite'

/** The link has the token behind '#'. It moves here, so that it leaves the address bar and the
 * history, and so that it is still there after the visit at GitHub or Google. It ends with the tab. */
export const keepToken = (token: string) => sessionStorage.setItem(PLACE, token)
export const keptToken = () => sessionStorage.getItem(PLACE)
export const forgetToken = () => sessionStorage.removeItem(PLACE)
