import { Router } from 'express'

const router = Router()

router.post('/ask', (req, res) => {
  const { query } = req.body
  if (!query) {
    res.status(400).json({ error: 'Query is required' })
    return
  }

  // Simulation for MVP: In a real app, this calls a fine-tuned LLM via Groq/TogetherAI
  const responses = [
    "The register 0x40021000 typically controls the RCC (Reset and Clock Control) for the system clock on STM32 devices.",
    "According to the datasheet, a NACK on the I2C bus usually indicates a missing pull-up resistor or an incorrect slave address.",
    "To optimize power, ensure you are using Sleep mode instead of just disabling the clock, and configure the WFI (Wait For Interrupt) instruction.",
    "The SPI baud rate is calculated by dividing the peripheral clock by (2 * (2^prescaler))."
  ]
  const answer = responses[Math.floor(Math.random() * responses.length)]
  
  res.json({ answer })
})

export default router
