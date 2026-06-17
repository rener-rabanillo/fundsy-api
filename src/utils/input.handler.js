const checkTextLength = (text) => {
    return text.length <= 50;
}

const checkEmail = (email) => {
    return (/^([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+)\.([a-zA-Z]{2,})$/).test(email);
}

const checkPassword = (password) => {
    return (/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*_\-+=:;"'.,<>?()[\]{}|\/\\])[a-zA-Z0-9!@#$%^&*_\-+=:;"'.,<>?()[\]{}|\/\\]{8,}$/).test(password);
}

export { checkTextLength, checkEmail, checkPassword };