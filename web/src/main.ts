import './style.css'
import { App } from './app'

const root = document.querySelector<HTMLElement>('#app')
if (!root) throw new Error('#app missing')

const app = new App(root)
void app.start()
