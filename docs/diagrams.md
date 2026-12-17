# Core decision flow

The [worker](ARCHITECTURE.md) supplies inputs and handles persistence and delivery. Each tick evaluates one level.

```mermaid
flowchart TD
    Tick[Tick and revision checkpoint] --> Active{Active and in session?}
    Active -- No --> Skip[Keep checkpoint]
    Active -- Yes --> Inputs[Validate quote and completed close independently]
    Inputs --> Break{Fresh armed break?}
    Break -- Yes --> Broken[Broken outcome and disarm]
    Break -- No --> Touch{New zone entry or point crossing?}
    Touch -- Yes --> Touched[Open touch episode]
    Touch -- No --> Near{Idle and within threshold?}
    Near -- Yes --> Approach[Enter approaching]
    Near -- No --> Retreat[Check open outcome and strict distance reset]
    Broken --> Cooldown{Same kind inside cooldown?}
    Touched --> Cooldown
    Approach --> Cooldown
    Cooldown -- No --> Reserve[Reserve notification]
    Cooldown -- Yes --> Save[Return checkpoint and any outcome]
    Reserve --> Save
    Retreat --> Save
```

A fresh close on or inside the unbroken side re-arms breaks. Distance resets alone cannot re-arm them.
