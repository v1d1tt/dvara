const PLACE = 'candidate-invite'

/** The link of a candidate has the token behind '#'. It moves here, so that it leaves the address
 * bar and the history, and a refresh still knows it. It ends with the tab. */
export const keepCandidateToken = (token: string) => sessionStorage.setItem(PLACE, token)
export const keptCandidateToken = () => sessionStorage.getItem(PLACE)
export const forgetCandidateToken = () => sessionStorage.removeItem(PLACE)
